import type { Prisma } from "@prisma/client";
import type { PrismaTx } from "../../lib/prisma";

/** Everything that can appear in an order's history. */
export type OrderEventType =
  | "placed"
  | "payment_received"
  | "payment_refused"
  | "shipped"
  | "shipment_changed"
  | "delivered"
  | "refunded"
  | "cancelled"
  | "note"
  | "return_requested"
  | "return_approved"
  | "return_declined";

/** One line of an order's history, in the same transaction as the change it describes. */
export async function recordEvent(
  tx: PrismaTx,
  e: { tenantId: string; orderId: string; type: OrderEventType; userId?: string | null; message?: string; data?: Record<string, unknown> }
): Promise<void> {
  await tx.orderEvent.create({
    data: {
      tenantId: e.tenantId,
      orderId: e.orderId,
      type: e.type,
      message: e.message,
      actorUserId: e.userId ?? undefined,
      data: e.data as Prisma.InputJsonValue | undefined,
    },
  });
}
