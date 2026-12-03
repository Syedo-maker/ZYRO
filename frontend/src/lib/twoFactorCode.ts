/** Platform admin two-step login (2026-12): what the code boxes accept. */

/** Typed digits only, at most 6, so a pasted "123 456" works. */
export const cleanAppCode = (typed: string): string => typed.replace(/\D/g, '').slice(0, 6)

/** A recovery code as the server compares it: capitals and digits only (ABCDE-FGHJK, any case, dash optional). */
export const cleanRecoveryCode = (typed: string): string => typed.toUpperCase().replace(/[^A-Z0-9]/g, '')
