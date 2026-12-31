import { z } from "zod";
import { discountCodeField } from "../discounts/discount.validation";

// Mirrors the checkout request bodies in backend/openapi.yaml.
export const deliveryFields = {
  name: z.string().trim().min(1).max(120),
  /** Needed for a courier to call ahead; the trust rules only check it looks like a number. */
  phone: z.string().trim().min(5).max(32),
  email: z.string().trim().email().max(254).optional().nullable(),
  address: z.object({
    line1: z.string().trim().min(1).max(200),
    line2: z.string().trim().max(200).optional().nullable(),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().max(100).optional().nullable(),
    postalCode: z.string().trim().max(32).optional().nullable(),
    country: z.string().trim().min(2).max(2).toUpperCase(),
  }),
};
const deliverySchema = z.object(deliveryFields);
export type DeliveryInput = z.infer<typeof deliverySchema>;

/** What both kinds of order may carry besides the address. */
export const orderExtras = {
  /** The total on the shopper's screen; the order is refused if it is no longer that. */
  expectedTotal: z.number().min(0).max(100_000_000).optional(),
  /** Keep the address for this signed-in shopper's next checkout. */
  saveAddress: z.boolean().optional(),
  /** The shopper ticked "Email me offers". */
  offers: z.boolean().optional(),
};

export const quoteSchema = z.object({
  shippingZoneId: z.string().min(1).optional(),
  city: z.string().trim().min(1).max(100).optional(),
  /** One code per order; checked against the store, the cart and the code's own rules. */
  discountCode: discountCodeField.optional(),
});
export type QuoteInput = z.infer<typeof quoteSchema>;

export const createSessionSchema = quoteSchema.omit({ city: true }).extend({ delivery: deliverySchema.optional(), ...orderExtras });
export type CreateSessionInput = z.infer<typeof createSessionSchema>;
