import { z } from "zod";
import { DEMO_SLUG_PREFIX } from "../../lib/demo";
import { MAX_PASSWORD_BYTES } from "../../lib/password";
import { STORE_CURRENCY_CODES } from "../../lib/currencies";

// Mirrors the request bodies defined in backend/openapi.yaml under auth_register/auth_login.
export const registerSchema = z.object({
  email: z.string().email().max(254),
  password: z
    .string()
    .min(8)
    .refine((p) => Buffer.byteLength(p, "utf8") <= MAX_PASSWORD_BYTES, {
      message: `Password must be at most ${MAX_PASSWORD_BYTES} bytes (about ${MAX_PASSWORD_BYTES} characters)`,
    }),
  storeName: z.string().min(1).max(120),
  storeSlug: z
    .string()
    .regex(/^[a-z0-9-]{3,50}$/, "Slug must be 3-50 lowercase letters, digits, or hyphens")
    .refine((s) => !s.startsWith(DEMO_SLUG_PREFIX), `Store addresses starting with "${DEMO_SLUG_PREFIX}" are reserved`),
  /** The currency the store sells in (lib/currencies.ts). Optional so older clients keep working: they get US dollars, as before. */
  currency: z.enum(STORE_CURRENCY_CODES).optional().default("USD"),
});
/** What register() accepts: the schema's input, so a caller that leaves out the currency gets the default. */
export type RegisterInput = z.input<typeof registerSchema>;

/**
 * A shopper's account: an ordinary user with no store. It works at every store on the platform;
 * a store's own customer record is created the first time they buy there.
 */
export const registerCustomerSchema = z.object({
  email: z.string().email().max(254),
  password: registerSchema.shape.password,
  name: z.string().trim().min(1).max(120).optional(),
});
export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>;

/** B1: asking for a reset link. `storeId` (optional) is the store whose sign-in page the shopper came from. */
export const forgotPasswordSchema = z.object({
  email: z.string().email().max(254),
  storeId: z.string().max(40).optional(),
});

/** A code from an authenticator app (6 digits, spaces allowed) or a recovery code (XXXXX-XXXXX). */
const appCode = z.string().trim().max(12).regex(/^[\d ]+$/, "code: 6 digits");
const recoveryCode = z.string().trim().max(40);

/**
 * B1: choosing a new password with a link. The same password rules as signing up. A platform admin
 * with two-step login on also sends a code (2026-12), and their password must meet the admin rule.
 */
export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: registerSchema.shape.password,
  code: appCode.optional(),
  recoveryCode: recoveryCode.optional(),
});

/** A platform admin's second sign-in step (2026-12): the challenge from /auth/login and one code. */
export const loginTwoFactorSchema = z
  .object({ challenge: z.string().min(20).max(2000), code: appCode.optional(), recoveryCode: recoveryCode.optional() })
  .strict()
  .refine((v) => !!v.code !== !!v.recoveryCode, "send either code or recoveryCode");

export const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().max(1000),
});
export type LoginInput = z.infer<typeof loginSchema>;
