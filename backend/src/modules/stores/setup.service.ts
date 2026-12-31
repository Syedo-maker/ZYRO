import { prisma } from "../../lib/prisma";
import { emailStatus } from "../../lib/email";
import { shopperCardsAvailable } from "../../lib/stripe";
import { Errors } from "../../errors/AppError";
import { FOR_SALE, Product } from "../../models/Product.model";
import { paymentsService } from "../payments/payments.service";

export type SetupStepId = "product" | "payment" | "delivery" | "email";
interface SetupStep {
  id: SetupStepId;
  done: boolean;
  /** The shop cannot open without it. Delivery is not: with no delivery area the shop delivers everywhere for free. */
  required: boolean;
}

/** What a refusal to open says about each missing step. */
const MISSING: Record<SetupStepId, string> = {
  product: "add a product",
  payment: "choose a way to be paid",
  delivery: "set a delivery price",
  email: "confirm your email",
};

/**
 * Getting a new shop ready, and opening or closing it. A shop made on the sign-up page starts closed; the
 * owner opens it once a shopper could really buy something there.
 */
export const setupService = {
  async get(storeId: string) {
    const [store, product, payment, deliveryAreas] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: storeId }, select: { isOpen: true, owner: { select: { emailVerifiedAt: true } } } }),
      Product.exists({ storeId, ...FOR_SALE }),
      paymentsService.getSettings(storeId),
      prisma.shippingZone.count({ where: { tenantId: storeId } }),
    ]);
    if (!store) throw Errors.notFound("Store");
    const steps: SetupStep[] = [
      { id: "product", done: product !== null, required: true },
      { id: "payment", done: payment.codEnabled || payment.bankTransferEnabled || shopperCardsAvailable(), required: true },
      { id: "delivery", done: deliveryAreas > 0, required: false },
      // Only where a link can be sent: an owner must not wait for an email that never comes.
      ...(emailStatus().configured ? [{ id: "email" as const, done: store.owner.emailVerifiedAt !== null, required: true }] : []),
    ];
    return { open: store.isOpen, canOpen: steps.every((s) => s.done || !s.required), steps };
  },

  async setOpen(storeId: string, open: boolean) {
    const setup = await this.get(storeId);
    const store = open ? await prisma.tenant.findUnique({ where: { id: storeId }, select: { deleteAt: true, pausedAt: true } }) : null;
    if (store?.pausedAt) throw Errors.conflict("ZYRO has paused your shop, so it cannot be opened now.");
    if (store?.deleteAt) throw Errors.conflict("Your shop is going to be deleted. Choose \"Keep my shop\" first.");
    if (open && !setup.open && !setup.canOpen) {
      const missing = setup.steps.filter((s) => s.required && !s.done).map((s) => MISSING[s.id]);
      throw Errors.conflict(`Before you open your shop, ${missing.join(" and ")}.`);
    }
    await prisma.tenant.update({ where: { id: storeId }, data: { isOpen: open } });
    return { ...setup, open };
  },
};
