import { prisma, prismaUnscoped } from "../../lib/prisma";
import { getStripeGateway, shopperCardsAvailable } from "../../lib/stripe";
import { minChargeMinor } from "../../lib/currencies";
import { env } from "../../config/env";
import { Errors } from "../../errors/AppError";
import { discountService } from "../discounts/discount.service";
import type { OrderSnapshot } from "../commerce/order.service";
import { savingsOf } from "../orders/order.presenter";
import type { CartOwner } from "../cart/cart.service";
import { addressService } from "../users/address.service";
import { assertExpectedTotal, priceCart } from "./cart.pricing";
import type { CreateSessionInput, DeliveryInput, QuoteInput } from "./checkout.validation";

/** Stripe requires a Checkout Session to stay open for at least 30 minutes. */
const SESSION_MINUTES = 31;

/** As the order keeps it: every field present, with the phone the courier calls. */
export const addressOf = (d: DeliveryInput) => ({ line1: d.address.line1, line2: d.address.line2 || null, city: d.address.city, state: d.address.state || null, postalCode: d.address.postalCode || null, country: d.address.country, phone: d.phone });

export const checkoutService = {
  /** A price preview for the checkout page: same math as the real session, nothing saved. */
  async quote(storeId: string, owner: CartOwner, input: QuoteInput) {
    const { tenant, snapshot, discount, options, chosen, delivers } = await priceCart(storeId, owner, input);
    const t = snapshot.totals;
    return {
      currency: tenant.currency,
      discount: discount ? { code: discount.code, type: discount.type.toLowerCase(), value: discount.value, automatic: discount.automatic } : null,
      subtotal: Number(t.subtotal),
      discountAmount: Number(t.discountAmount),
      taxAmount: Number(t.taxAmount),
      /** True when the prices already hold the tax: it is shown, not added. */
      taxIncluded: tenant.pricesIncludeTax,
      shippingAmount: Number(t.shippingAmount),
      /** What delivery to this city costs; before a city is given, every area of the shop. */
      delivery: { delivers, options, chosenId: chosen?.id ?? null },
      total: Number(t.total),
    };
  },

  /**
   * Prices the shopper's cart, freezes it as a CheckoutSession snapshot, and creates the
   * Stripe-hosted checkout page. No order exists yet: the webhook creates it once Stripe
   * confirms payment (webhook.service.ts).
   */
  async createSession(storeId: string, owner: CartOwner, input: CreateSessionInput) {
    // Fail early with a clear 503 if shoppers cannot pay by card, before touching any data. Payments
    // already started are not affected: the webhook still turns them into orders.
    if (!shopperCardsAvailable()) throw Errors.serviceUnavailable("Card payment is not available. Choose another way to pay.");
    const stripe = getStripeGateway();

    const { delivery } = input;
    const priced = await priceCart(storeId, owner, { ...input, city: delivery?.address.city }, true);
    const { key, tenant, discount, subtotalCents } = priced;
    const snapshot: OrderSnapshot = { ...priced.snapshot, ...(delivery ? { delivery: { name: delivery.name, phone: delivery.phone, address: addressOf(delivery), ...(input.offers ? { offers: true } : {}) } } : {}) };
    const { lines, totals, shipping } = snapshot;
    assertExpectedTotal(input.expectedTotal, totals.totalCents, tenant.currency);
    await discountService.assertFirstUse(discount, storeId, { userId: owner.kind === "user" ? owner.id : null, email: delivery?.email, phone: delivery?.phone });

    // Stripe refuses a card payment under its minimum (lib/currencies.ts), so say so here, before
    // the shopper is sent to a payment page that would fail. A discount must never cause it either.
    const minCents = minChargeMinor(tenant.currency);
    if (totals.totalCents < minCents) {
      if (discount) throw Errors.validation("After this discount the order total is too small to pay for online; remove the code or add more to your cart");
      throw Errors.validation(`The smallest order that can be paid for online is ${(minCents / 100).toFixed(2)} ${tenant.currency}; add more to your cart`);
    }

    if (discount) {
      // Starting a new checkout for this cart supersedes any of its own still-pending holds on
      // a discount code, so retrying an abandoned attempt never lets the same cart hold a
      // limited code's last use twice over (a security review found the old code only ever
      // checked OTHER carts' holds, letting one shopper hoard a "1 use" code across unlimited
      // parallel, unpaid sessions - discount.service.ts's assertCanHold). The Stripe session is
      // expired FIRST and only marked FAILED here once Stripe confirms it can no longer be
      // paid, so a shopper genuinely mid-payment on an older tab is never silently short-changed
      // of an order they paid for: if expiring fails for any reason (already paid, already
      // expired, a network error), that old hold is left exactly as it was and still counts
      // below, same as any other real reservation.
      const stale = await prisma.checkoutSession.findMany({
        where: { tenantId: storeId, cartKey: key, status: "PENDING", expiresAt: { gt: new Date() }, discountCodeId: { not: null } },
        select: { id: true, stripeSessionId: true },
      });
      for (const s of stale) {
        if (!s.stripeSessionId) continue;
        try {
          await stripe.expireCheckoutSession(s.stripeSessionId);
        } catch {
          continue;
        }
        await prisma.checkoutSession.updateMany({
          where: { id: s.id, tenantId: storeId, status: "PENDING" },
          data: { status: "FAILED", failureReason: "Superseded by a new checkout for this cart" },
        });
      }
    }

    const expiresAt = new Date(Date.now() + SESSION_MINUTES * 60 * 1000);
    // With a code, the record is created in the same transaction that checks the code still has
    // a use to give, so the pending checkout holds that use from the moment it exists.
    const record = await prisma.$transaction(async (tx) => {
      if (discount) await discountService.assertCanHold(tx, storeId, discount.codeId, subtotalCents, lines);
      return tx.checkoutSession.create({
        data: {
          tenantId: storeId,
          userId: owner.kind === "user" ? owner.id : undefined,
          cartKey: key,
          snapshot: snapshot as unknown as object,
          totalCents: totals.totalCents,
          currency: tenant.currency,
          discountCodeId: discount?.codeId,
          expiresAt,
        },
      });
    });

    const taxCents = totals.taxIncluded ? 0 : Math.round(Number(totals.taxAmount) * 100);
    if (delivery && input.saveAddress && owner.kind === "user") await addressService.remember(owner.id, { ...delivery.address, name: delivery.name, phone: delivery.phone });
    try {
      const customerEmail =
        owner.kind === "user"
          ? (await prismaUnscoped.user.findUnique({ where: { id: owner.id }, select: { email: true } }))?.email
          : undefined;

      const session = await stripe.createCheckoutSession({
        checkoutSessionId: record.id,
        tenantId: storeId,
        currency: tenant.currency,
        customerEmail: delivery?.email ?? customerEmail,
        lineItems: [
          ...lines.map((l) => ({
            name: l.title,
            unitAmountCents: Math.round(l.unitPrice * 100),
            quantity: l.quantity,
          })),
          ...(taxCents > 0 ? [{ name: "Tax", unitAmountCents: taxCents, quantity: 1 }] : []),
        ],
        shipping: shipping ? { name: shipping.name, amountCents: Math.round(shipping.amount * 100) } : undefined,
        discount:
          discount && Number(totals.discountAmount) > 0
            ? { name: `Discount ${discount.code}`, amountOffCents: Math.round(Number(totals.discountAmount) * 100) }
            : undefined,
        // The address typed here is the one that was priced; the card page asks for one only without it.
        shippingCountries: delivery ? null : env.shippingCountries,
        successUrl: `${env.storefrontUrl}/store/${tenant.slug}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${env.storefrontUrl}/store/${tenant.slug}/cart`,
        expiresAt,
      });

      await prisma.checkoutSession.updateMany({
        where: { id: record.id, tenantId: storeId },
        data: { stripeSessionId: session.id },
      });
      return { checkoutUrl: session.url };
    } catch (err) {
      await prisma.checkoutSession.updateMany({
        where: { id: record.id, tenantId: storeId },
        data: { status: "FAILED", failureReason: "Could not create the Stripe session" },
      });
      throw err;
    }
  },

  /**
   * What the confirmation page shows after Stripe redirects back. The webhook, not the
   * redirect, creates the order, so it may not exist yet: the page polls until this
   * answers "completed". The unguessable Stripe session id in the URL is the only
   * credential, and only order-confirmation details are returned.
   */
  async getSessionStatus(storeId: string, stripeSessionId: string) {
    const record = await prisma.checkoutSession.findFirst({ where: { tenantId: storeId, stripeSessionId } });
    if (!record) throw Errors.notFound("Checkout session");

    const state = record.status.toLowerCase() as "pending" | "completed" | "expired" | "refunded" | "failed";
    if (record.status !== "COMPLETED" || !record.orderId) return { state, order: null };

    const order = await prisma.order.findFirst({
      where: { id: record.orderId, tenantId: storeId },
      include: { items: true, customer: true },
    });
    if (!order) return { state, order: null };

    return {
      state,
      order: {
        orderNumber: order.orderNumber,
        trackingToken: order.trackingToken,
        status: order.status.toLowerCase(),
        total: Number(order.total.toString()),
        currency: order.currency,
        email: order.guestEmail ?? order.customer?.email ?? null,
        shippingName: order.shippingName,
        items: order.items.map((i) => ({
          title: i.productTitleSnapshot,
          quantity: i.quantity,
          lineTotal: Number(i.lineTotal.toString()),
        })),
        /** "You saved": the products' own discounts on what was bought. */
        savings: savingsOf(order.items),
      },
    };
  },
};
