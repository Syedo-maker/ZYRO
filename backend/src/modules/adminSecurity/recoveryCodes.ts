import { createHash, randomInt } from "node:crypto";

/**
 * Recovery codes: 10 single-use codes for a platform admin who cannot reach their authenticator app.
 * Each is 10 characters from an alphabet without look-alikes (no 0/O, 1/I/L), shown as XXXXX-XXXXX:
 * about 49 bits each, so a SHA-256 hash is enough to store them, and they can be typed in any case,
 * with or without the dash.
 */
export const RECOVERY_CODE_COUNT = 10;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    const chars = Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
}

/** The form a code is compared in: capitals, nothing but letters and digits. */
export const normalizeRecoveryCode = (typed: string): string => typed.toUpperCase().replace(/[^A-Z0-9]/g, "");

export const hashRecoveryCode = (code: string): string => createHash("sha256").update(normalizeRecoveryCode(code)).digest("hex");

export const looksLikeRecoveryCode = (typed: string): boolean => normalizeRecoveryCode(typed).length === 10;
