import { z } from "zod";
import type { OrderStatus, SalesChannel, ShipmentStatus } from "@prisma/client";
import { ORDER_VIEWS } from "./order.views";

// Mirrors the order request shapes in backend/openapi.yaml (lowercase on the wire, uppercase in the database).
const orderStatus = z
  .enum(["pending", "paid", "fulfilled", "completed", "cancelled", "refunded"])
  .transform((v) => v.toUpperCase() as OrderStatus);

export const listOrdersQuerySchema = z.object({
  status: orderStatus.optional(),
  channel: z
    .enum(["online", "pos"])
    .transform((v) => v.toUpperCase() as SalesChannel)
    .optional(),
  /** What the merchant is looking for, across payment and shipping: see order.views.ts. */
  view: z.enum(ORDER_VIEWS).optional(),
  tag: z.string().trim().min(1).max(40).optional(),
  customerId: z.string().min(1).max(60).optional(),
  /** An order number, or part of a name, email, phone or tracking number. */
  q: z.string().trim().min(1).max(100).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  offset: z.coerce.number().int().min(0).optional().default(0),
});
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export const myOrdersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export const updateStatusSchema = z.object({ status: orderStatus });

export const refundSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
    /** Put the items back in stock. When absent, units that never left the shop go back and sent ones do not. */
    restock: z.boolean().optional(),
    /** Which units to refund. Without items and without an amount, everything still refundable is. */
    items: z
      .array(
        z.object({
          orderItemId: z.string().min(1).max(60),
          quantity: z.number().int().min(1).max(100_000),
          /** Whether these units had already been sent; only needed when the line has both kinds. */
          shipped: z.boolean().optional(),
        })
      )
      .min(1)
      .max(200)
      .optional(),
    /** Also give back the delivery charge. */
    shipping: z.boolean().optional(),
    /** Overrides the amount worked out from the items, or on its own: a refund without items coming back. */
    amount: z.number().positive().max(99_999_999).multipleOf(0.01).optional(),
    returnRequestId: z.string().min(1).max(60).optional(),
  })
  .strict();
export type RefundInput = z.infer<typeof refundSchema>;

const carrier = z.string().trim().max(100).optional();
const trackingNumber = z.string().trim().max(100).optional();
const toStatus = (v: string) => v.toUpperCase() as ShipmentStatus;

export const createShipmentSchema = z.object({
  carrier,
  trackingNumber,
  status: z.enum(["pending", "shipped"]).default("shipped").transform(toStatus),
  /** Without items, everything that is left goes in this parcel. */
  items: z.array(z.object({ orderItemId: z.string().min(1).max(60), quantity: z.number().int().min(1).max(100_000) })).min(1).max(200).optional(),
});
export type CreateShipmentInput = z.infer<typeof createShipmentSchema>;

export const updateShipmentSchema = z
  .object({ carrier, trackingNumber, status: z.enum(["pending", "shipped", "delivered", "cancelled"]).transform(toStatus).optional() })
  .refine((v) => v.carrier !== undefined || v.trackingNumber !== undefined || v.status !== undefined, {
    message: "Send at least one of carrier, trackingNumber or status",
  });
export type UpdateShipmentInput = z.infer<typeof updateShipmentSchema>;

export const noteSchema = z.object({ message: z.string().trim().min(1).max(2000) });

export const tagSchema = z.string().trim().min(1).max(40);
export const tagsSchema = z.object({ tags: z.array(tagSchema).max(20) });

const orderIds = z.array(z.string().min(1).max(60)).min(1).max(100);
export const bulkSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ship"), orderIds }),
  z.object({ action: z.literal("add_tag"), orderIds, tag: tagSchema }),
  z.object({ action: z.literal("remove_tag"), orderIds, tag: tagSchema }),
]);
export type BulkInput = z.infer<typeof bulkSchema>;
