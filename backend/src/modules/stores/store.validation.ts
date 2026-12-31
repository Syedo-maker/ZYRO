import { z } from "zod";
import { STORE_CURRENCY_CODES } from "../../lib/currencies";

// Mirrors store_branding_update's request body in backend/openapi.yaml.
export const updateBrandingSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  logoUrl: z.string().url().optional(),
  themeColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "themeColor must be a 6-digit hex color, e.g. #0B3B33")
    .optional(),
  // Issue 2: both of these are about how the shop appears in the public directory at /shop.
  // One line, because the directory shows a card and not a page.
  description: z.string().trim().max(200).nullable().optional(),
  listedInDirectory: z.boolean().optional(),
});
export type UpdateBrandingInput = z.infer<typeof updateBrandingSchema>;

/** How customers reach the shop. Null clears it. */
export const updateContactSchema = z.object({
  contactEmail: z.string().trim().toLowerCase().email().max(254).nullable().optional(),
  contactPhone: z
    .string()
    .trim()
    .max(40)
    .refine((v) => /^\+?[\d\s()-]+$/.test(v) && v.replace(/\D/g, "").length >= 8, "Enter a phone number, for example 0300 1234567")
    .nullable()
    .optional(),
});
export type UpdateContactInput = z.infer<typeof updateContactSchema>;

export const updateCurrencySchema = z.object({ currency: z.enum(STORE_CURRENCY_CODES) });

/** "Include my shop's sales in shared platform trends" (Product Scout, Trend Scout). */
export const updateTrendSharingSchema = z.object({ shareSalesInTrends: z.boolean() });
export type UpdateTrendSharingInput = z.infer<typeof updateTrendSharingSchema>;
export type UpdateCurrencyInput = z.infer<typeof updateCurrencySchema>;

// A host name such as shop.example.com: lowercase letters, digits and hyphens in dot-separated
// labels, at least two labels. No scheme, port, path or wildcard, so nothing but a plain host can
// be stored (and later used to route requests).
const HOSTNAME = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const updateDomainSchema = z.object({
  customDomain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(HOSTNAME, "Enter a domain such as shop.example.com (no https://, port or path)")
    .nullable(),
});
export type UpdateDomainInput = z.infer<typeof updateDomainSchema>;

/** The tax rate on the store's taxable products, and whether its prices already hold it. */
export const taxSchema = z.object({ taxRate: z.number().min(0).max(100), pricesIncludeTax: z.boolean() });
export type TaxInput = z.infer<typeof taxSchema>;

/** Whether the shop shows itself to shoppers and takes orders. */
export const openSchema = z.object({ open: z.boolean() }).strict();
