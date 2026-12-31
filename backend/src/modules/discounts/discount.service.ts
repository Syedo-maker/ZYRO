import { Prisma, type DiscountType } from "@prisma/client";
import { prisma, PrismaTx } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { phoneKeyOf } from "../customers/customer.service";
import { evaluateDiscountCode, normalizeCode, statusOf, type DiscountCodeState, type DiscountLine } from "./discount.rules";
import type { CreateDiscountInput, UpdateDiscountInput } from "./discount.validation";

type Db = PrismaTx | typeof prisma;
type Row = Prisma.DiscountCodeGetPayload<object>;

const num = (d: Prisma.Decimal) => Number(d.toString());
const cents = (d: Prisma.Decimal | null) => (d === null ? null : Math.round(Number(d.toString()) * 100));

/** A discount that passed every rule for a given cart, ready to be applied to its totals. */
export interface ResolvedDiscount {
  codeId: string;
  code: string;
  type: DiscountType;
  value: number;
  /** What it takes off the goods. */
  discountCents: number;
  /** Delivery costs nothing. */
  freeShipping: boolean;
  automatic: boolean;
  oncePerCustomer: boolean;
}

/** A discount as calculateTotals takes it: the amount worked out here, whatever kind it is. */
export const amountOff = (d: ResolvedDiscount | null) => (d ? { type: "FIXED" as const, value: d.discountCents / 100 } : null);

const resolved = (row: Row, discountCents: number): ResolvedDiscount => ({
  codeId: row.id,
  code: row.code,
  type: row.type,
  value: num(row.value),
  discountCents,
  freeShipping: row.type === "FREE_SHIPPING",
  automatic: row.automatic,
  oncePerCustomer: row.oncePerCustomer,
});

/** Who is buying, as far as the shop knows. */
export interface Buyer {
  userId?: string | null;
  customerId?: string | null;
  email?: string | null;
  phone?: string | null;
}

const USED_ALREADY = "You have already used this discount code. It can be used once per customer.";

/** Whether this buyer, by account, email or phone, has an earlier order with the code. A cancelled order gives it back. */
async function usedBefore(db: Db, tenantId: string, codeId: string, who: Buyer, exceptOrderId?: string): Promise<boolean> {
  const phoneKey = phoneKeyOf(who.phone);
  const same: Prisma.OrderWhereInput[] = [
    ...(who.customerId ? [{ customerId: who.customerId }] : []),
    ...(who.userId ? [{ customer: { is: { userId: who.userId } } }] : []),
    ...(who.email ? [{ guestEmail: { equals: who.email, mode: "insensitive" as const } }, { customer: { is: { email: { equals: who.email, mode: "insensitive" as const } } } }] : []),
    ...(phoneKey ? [{ customer: { is: { phoneKey } } }] : []),
  ];
  if (same.length === 0) return false;
  const order = await db.order.findFirst({
    where: { tenantId, discountCodeId: codeId, status: { not: "CANCELLED" }, ...(exceptOrderId ? { id: { not: exceptOrderId } } : {}), OR: same },
    select: { id: true },
  });
  return order !== null;
}

/** Checkouts in progress that will use the code. A session lapses on its own when `expiresAt` passes, so nothing can leak. */
async function reservedCount(db: Db, tenantId: string, codeId: string, now: Date, excludeCartKey?: string) {
  return db.checkoutSession.count({
    where: {
      tenantId,
      discountCodeId: codeId,
      status: "PENDING",
      expiresAt: { gt: now },
      ...(excludeCartKey ? { cartKey: { not: excludeCartKey } } : {}),
    },
  });
}

const stateOf = (row: Row, reserved: number): DiscountCodeState => ({
  type: row.type,
  value: num(row.value),
  active: row.active,
  startsAt: row.startsAt,
  expiresAt: row.expiresAt,
  buyQuantity: row.buyQuantity,
  getQuantity: row.getQuantity,
  productIds: row.productIds,
  minSubtotalCents: cents(row.minSubtotal),
  usageLimit: row.usageLimit,
  usageCount: row.usageCount,
  reserved,
});

const toView = (row: Row, now: Date) => ({
  id: row.id,
  code: row.code,
  automatic: row.automatic,
  type: row.type.toLowerCase(),
  value: num(row.value),
  buyQuantity: row.buyQuantity,
  getQuantity: row.getQuantity,
  productIds: row.productIds,
  oncePerCustomer: row.oncePerCustomer,
  startsAt: row.startsAt,
  minSubtotal: row.minSubtotal === null ? null : num(row.minSubtotal),
  expiresAt: row.expiresAt,
  usageLimit: row.usageLimit,
  usageCount: row.usageCount,
  active: row.active,
  status: statusOf(stateOf(row, 0), now),
  createdAt: row.createdAt,
});

export const discountService = {
  /**
   * Checks a typed code against a cart subtotal and says what it would take off. Throws a
   * 400 with a plain reason when it cannot be used. An unknown code and a wrong-store code
   * look the same (codes are per store), so nothing about other stores leaks.
   * `excludeCartKey` leaves the shopper's own earlier attempt out of the reserved count,
   * so retrying a checkout does not block them with their own abandoned page.
   */
  async resolve(
    db: Db,
    tenantId: string,
    rawCode: string,
    subtotalCents: number,
    opts: { excludeCartKey?: string; now?: Date; lines?: DiscountLine[] } = {}
  ): Promise<ResolvedDiscount> {
    const now = opts.now ?? new Date();
    const row = await db.discountCode.findFirst({ where: { tenantId, code: normalizeCode(rawCode), automatic: false } });
    if (!row) throw Errors.discountInvalid("That discount code is not valid.");

    const reserved = row.usageLimit === null ? 0 : await reservedCount(db, tenantId, row.id, now, opts.excludeCartKey);
    const verdict = evaluateDiscountCode(stateOf(row, reserved), subtotalCents, now, opts.lines);
    if (!verdict.ok) throw Errors.discountInvalid(verdict.message);
    return resolved(row, verdict.discountCents);
  },

  /** The automatic discounts this cart qualifies for. The caller applies the best one. None may make the goods free. */
  async automatic(db: Db, tenantId: string, lines: DiscountLine[], subtotalCents: number): Promise<ResolvedDiscount[]> {
    const rows = await db.discountCode.findMany({ where: { tenantId, automatic: true, active: true }, orderBy: { createdAt: "asc" } });
    const now = new Date();
    return rows.flatMap((row) => {
      const verdict = evaluateDiscountCode(stateOf(row, 0), subtotalCents, now, lines);
      return verdict.ok && verdict.discountCents < subtotalCents ? [resolved(row, verdict.discountCents)] : [];
    });
  },

  /** Refuses a once-per-customer code to someone who has used it. */
  async assertFirstUse(discount: ResolvedDiscount | null, tenantId: string, who: Buyer): Promise<void> {
    if (discount?.oncePerCustomer && (await usedBefore(prisma, tenantId, discount.codeId, who))) throw Errors.discountInvalid(USED_ALREADY);
  },

  /**
   * Holds one use of a code for a checkout that is about to be created. Runs in the
   * transaction that creates the CheckoutSession: the code's row is locked first, so two
   * shoppers racing for the last use are handled one after the other and the loser is told
   * the code is used up, instead of both paying for a discount that no longer exists.
   *
   * Counts every currently-held reservation, including this same cart's own (unlike
   * `resolve()`'s read-only preview, this call is the one that actually creates a hold, so it
   * must never exclude anything: a security review found that excluding the caller's own cart
   * key here let one shopper hold a limited code's last use across unlimited parallel, unpaid
   * checkout sessions, since each new one only ever saw OTHER carts' holds. The cart's own
   * earlier holds are superseded before this runs (checkout.service.ts createSession), so a
   * shopper genuinely retrying an abandoned attempt is unaffected; only a second cart or a
   * second concurrent attempt this one doesn't know about is ever really "in the way".
   */
  async assertCanHold(tx: PrismaTx, tenantId: string, codeId: string, subtotalCents: number, lines?: DiscountLine[]): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "DiscountCode" WHERE "id" = ${codeId} AND "tenantId" = ${tenantId} FOR UPDATE`;
    const row = await tx.discountCode.findFirst({ where: { id: codeId, tenantId } });
    if (!row) throw Errors.discountInvalid("That discount code is not valid.");
    const reserved = row.usageLimit === null ? 0 : await reservedCount(tx, tenantId, codeId, new Date());
    const verdict = evaluateDiscountCode(stateOf(row, reserved), subtotalCents, new Date(), lines);
    if (!verdict.ok) throw Errors.discountInvalid(verdict.message);
  },

  /**
   * Counts one use, inside the transaction that writes the order.
   * - `strict` (in-store sales, which are paid on the spot): the same statement that counts
   *   the use also checks the code is still active, unexpired and under its limit
   *   (counting checkouts in progress), so two tills cannot both take the last use. If it
   *   fails the whole sale rolls back.
   * - `honour` (online orders, paid before the order is written): the shopper was already
   *   charged the discounted price, so the order is always recorded and the use counted.
   *   The use was held when the checkout began, so this only exceeds the limit if the
   *   merchant lowered it or switched the code off in the meantime.
   */
  async redeem(tx: PrismaTx, args: { tenantId: string; codeId: string; mode: "strict" | "honour"; orderId?: string; who?: Buyer }): Promise<void> {
    const { tenantId, codeId } = args;
    if (args.mode === "honour") {
      await tx.discountCode.updateMany({ where: { id: codeId, tenantId }, data: { usageCount: { increment: 1 } } });
      return;
    }
    const changed = await tx.$executeRaw`
      UPDATE "DiscountCode" d SET "usageCount" = d."usageCount" + 1
      WHERE d."id" = ${codeId} AND d."tenantId" = ${tenantId}
        AND d."active"
        AND (d."startsAt" IS NULL OR d."startsAt" <= now())
        AND (d."expiresAt" IS NULL OR d."expiresAt" > now())
        AND (d."usageLimit" IS NULL OR d."usageCount" + (
              SELECT count(*) FROM "CheckoutSession" c
              WHERE c."discountCodeId" = d."id" AND c."status" = 'PENDING' AND c."expiresAt" > now()
            ) < d."usageLimit")`;
    if (changed === 0) throw Errors.conflict("This discount code can no longer be used; remove it and try again");
    // The update above holds the code's row until this order is written, so two orders by one person cannot both pass.
    if (args.who) {
      const row = await tx.discountCode.findFirst({ where: { id: codeId, tenantId }, select: { oncePerCustomer: true } });
      if (row?.oncePerCustomer && (await usedBefore(tx, tenantId, codeId, args.who, args.orderId))) throw Errors.discountInvalid(USED_ALREADY);
    }
  },

  // ---- Merchant management ----

  async list(tenantId: string) {
    const now = new Date();
    const rows = await prisma.discountCode.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: 200 });
    return rows.map((r) => toView(r, now));
  },

  async create(tenantId: string, input: CreateDiscountInput) {
    try {
      const row = await prisma.discountCode.create({
        data: {
          tenantId,
          code: input.code,
          type: input.type,
          automatic: input.automatic,
          value: (input.value ?? 0).toFixed(2),
          buyQuantity: input.buyQuantity,
          getQuantity: input.getQuantity,
          productIds: input.productIds,
          oncePerCustomer: input.oncePerCustomer,
          startsAt: input.startsAt,
          minSubtotal: input.minSubtotal === undefined ? undefined : input.minSubtotal.toFixed(2),
          expiresAt: input.expiresAt,
          usageLimit: input.usageLimit,
          active: input.active,
        },
      });
      return toView(row, new Date());
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw Errors.conflict(`A discount named ${input.code} already exists in this shop`);
      }
      throw err;
    }
  },

  async update(tenantId: string, codeId: string, input: UpdateDiscountInput) {
    const existing = await prisma.discountCode.findFirst({ where: { id: codeId, tenantId } });
    if (!existing) throw Errors.notFound("Discount code");
    if (input.usageLimit != null && input.usageLimit < existing.usageCount) {
      throw Errors.validation(`This code has already been used ${existing.usageCount} times; the limit cannot be lower than that`);
    }
    if (existing.automatic && input.usageLimit != null) throw Errors.validation("Only a code can have a usage limit");
    const starts = input.startsAt === undefined ? existing.startsAt : input.startsAt;
    const ends = input.expiresAt === undefined ? existing.expiresAt : input.expiresAt;
    if (starts && ends && starts >= ends) throw Errors.validation("The last day must be after the first day");
    await prisma.discountCode.updateMany({
      where: { id: codeId, tenantId },
      data: {
        ...(input.active !== undefined ? { active: input.active } : {}),
        ...(input.usageLimit !== undefined ? { usageLimit: input.usageLimit } : {}),
        ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
        ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
        ...(input.minSubtotal !== undefined ? { minSubtotal: input.minSubtotal === null ? null : input.minSubtotal.toFixed(2) } : {}),
      },
    });
    const row = await prisma.discountCode.findFirst({ where: { id: codeId, tenantId } });
    return toView(row!, new Date());
  },

  /** What the storefront calls before checkout: would this code apply to a cart of this size, and for how much? */
  async validate(tenantId: string, rawCode: string, cartTotal: number, cartKey?: string) {
    const found = await discountService.resolve(prisma, tenantId, rawCode, Math.round(cartTotal * 100), { excludeCartKey: cartKey });
    return {
      valid: true as const,
      code: found.code,
      type: found.type.toLowerCase(),
      value: found.value,
      discountAmount: found.discountCents / 100,
    };
  },
};
