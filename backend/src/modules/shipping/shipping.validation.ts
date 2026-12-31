import { z } from "zod";
import { cityKey } from "./delivery";

const days = z.number().int().min(0).max(60).nullable().default(null);

// Mirrors ShippingZoneInput in backend/openapi.yaml.
export const shippingZoneSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    /** Only shown to the shop's team; areas made before cities existed have one. */
    region: z.string().trim().max(100).optional(),
    cities: z
      .array(z.string().trim().min(1).max(60))
      .max(200, "An area can name at most 200 cities")
      .default([])
      .transform((list) => [...new Map(list.map((c) => [cityKey(c), c])).values()]),
    rateAmount: z.number().min(0).max(100000),
    freeAbove: z.number().min(0).max(10_000_000).nullable().default(null),
    minDays: days,
    maxDays: days,
  })
  .refine((v) => v.minDays === null || v.maxDays === null || v.minDays <= v.maxDays, { message: "The shortest delivery time cannot be longer than the longest" });
export type ShippingZoneInput = z.infer<typeof shippingZoneSchema>;
