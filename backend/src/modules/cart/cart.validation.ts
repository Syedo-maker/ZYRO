import { z } from "zod";

// Mirrors the cart request bodies in backend/openapi.yaml.
export const addItemSchema = z.object({
  productId: z.string().min(1).max(64),
  /** The option chosen; needed for a product with options, and only then. */
  variantId: z.string().min(1).max(64).optional(),
  quantity: z.number().int().min(1).max(999),
});

export const updateItemSchema = z.object({
  quantity: z.number().int().min(1).max(999),
});
