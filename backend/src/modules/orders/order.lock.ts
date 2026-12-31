import type { PrismaTx } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";

/**
 * Takes the order's row for the rest of the transaction. Everything that ships, refunds, cancels or
 * settles an order starts with this, so two people acting on one order go one after the other and the
 * second sees what the first did. Raw SQL, so the tenant is written in by hand.
 */
export async function lockOrder(tx: PrismaTx, tenantId: string, orderId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Order" WHERE "id" = ${orderId} AND "tenantId" = ${tenantId} FOR UPDATE`;
  if (rows.length === 0) throw Errors.notFound("Order");
}

/** While a refund is on its way to the card provider, nothing else may change what it was worked out from. */
export async function assertNoOpenRefund(tx: PrismaTx, orderId: string): Promise<void> {
  if (await tx.refundAttempt.findFirst({ where: { openKey: orderId }, select: { id: true } })) {
    throw Errors.conflict("A refund for this order is still being sent. Finish it first.");
  }
}
