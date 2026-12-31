import { z } from "zod";
import type { DiscountType } from "@prisma/client";
import { normalizeCode } from "./discount.rules";

// Mirrors the discount request shapes in backend/openapi.yaml (lowercase on the wire).
const money = z.number().finite().min(0).max(1_000_000);
const pieces = z.number().int().min(1).max(100);

export const createDiscountSchema = z
  .object({
    /** What shoppers type, or for an automatic discount the name they see ("Eid sale"). */
    code: z.string().trim().min(3).max(30),
    automatic: z.boolean().optional().default(false),
    type: z.enum(["percentage", "fixed", "free_shipping", "buy_x_get_y"]).transform((v) => v.toUpperCase() as DiscountType),
    /** Only for a percentage or an amount off. */
    value: z.number().finite().positive().max(1_000_000).optional(),
    buyQuantity: pieces.optional(),
    getQuantity: pieces.optional(),
    /** Buy and get: which products count. Empty for all of them. */
    productIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(100).optional().default([]),
    minSubtotal: money.optional(),
    startsAt: z.coerce.date().optional(),
    expiresAt: z.coerce.date().optional(),
    usageLimit: z.number().int().min(1).max(10_000_000).optional(),
    oncePerCustomer: z.boolean().optional().default(false),
    active: z.boolean().optional().default(true),
  })
  .refine((v) => v.automatic || /^[A-Za-z0-9_-]{3,30}$/.test(v.code), { message: "A code is 3 to 30 letters, digits, hyphens or underscores", path: ["code"] })
  .transform((v) => (v.automatic ? v : { ...v, code: normalizeCode(v.code) }))
  .refine((v) => (v.type === "PERCENTAGE" || v.type === "FIXED") === (v.value !== undefined), { message: "Say how much a percentage or an amount off takes off; the other discounts have no amount", path: ["value"] })
  .refine((v) => (v.type === "BUY_X_GET_Y" ? v.buyQuantity !== undefined && v.getQuantity !== undefined : v.buyQuantity === undefined && v.getQuantity === undefined && v.productIds.length === 0), {
    message: "Say how many to buy and how many are free, only for that kind of discount",
    path: ["buyQuantity"],
  })
  .refine((v) => !v.automatic || (v.usageLimit === undefined && !v.oncePerCustomer), { message: "Only a code can have a usage limit or be once per customer", path: ["automatic"] })
  .refine((v) => !v.startsAt || !v.expiresAt || v.startsAt < v.expiresAt, { message: "The last day must be after the first day", path: ["expiresAt"] })
  .refine((v) => v.value === undefined || v.type !== "PERCENTAGE" || v.value <= 100, { message: "A percentage discount cannot be more than 100", path: ["value"] })
  .refine((v) => !v.expiresAt || v.expiresAt.getTime() > Date.now(), { message: "The expiry date must be in the future", path: ["expiresAt"] });
export type CreateDiscountInput = z.infer<typeof createDiscountSchema>;

/** Only the settings that are safe to change after a code exists; the code, type and value are fixed. */
export const updateDiscountSchema = z
  .object({
    active: z.boolean().optional(),
    /** null removes the limit. */
    usageLimit: z.number().int().min(1).max(10_000_000).nullable().optional(),
    /** null removes the expiry. */
    expiresAt: z.coerce.date().nullable().optional(),
    startsAt: z.coerce.date().nullable().optional(),
    minSubtotal: money.nullable().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "Send at least one field to change" });
export type UpdateDiscountInput = z.infer<typeof updateDiscountSchema>;

export const validateDiscountSchema = z.object({
  code: z.string().trim().min(1).max(30),
  cartTotal: money,
});

/** A discount code typed by a shopper or cashier; checked against the store by the service. */
export const discountCodeField = z.string().trim().min(1).max(30);
