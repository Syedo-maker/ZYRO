import { MAX_PASSWORD_BYTES } from "../../lib/password";

/**
 * The password rule for platform admin accounts (2026-12), stricter than for store owners: at least
 * 14 characters, not a well-known password, not the demo password, nothing taken from the email or
 * the product name, and not one character repeated. Every problem is reported in plain words; the
 * password itself is never echoed back.
 */
export const ADMIN_PASSWORD_MIN = 14;

/** The public demo passwords (scripts/seed-demo.ts); the private one is checked against the demo accounts. */
export const PUBLIC_DEMO_PASSWORDS = ["Demo-Video-2026", "demo-pass-123"];

// A short list of the passwords most often found in leaks, and words people build passwords around.
// Compared without case, and also with trailing digits and symbols taken off.
const COMMON = new Set(
  [
    "password", "passw0rd", "password1", "password123", "123456789", "1234567890", "12345678910", "qwerty", "qwertyuiop",
    "qwerty123", "1q2w3e4r", "1q2w3e4r5t", "abc123", "iloveyou", "letmein", "welcome", "welcome1", "admin", "administrator",
    "admin123", "monkey", "dragon", "football", "baseball", "sunshine", "princess", "trustno1", "superman", "batman",
    "starwars", "shadow", "master", "michael", "jennifer", "computer", "internet", "whatever", "changeme", "secret",
    "pakistan", "pakistan123", "lahore", "karachi", "islamabad", "zxcvbnm", "asdfghjkl", "asdfghjkl123", "aaaaaaaaaaaaaa",
    "correcthorsebatterystaple", "ilovepakistan", "letmein123", "qazwsxedc", "1qaz2wsx3edc", "default", "login", "access",
  ].map((p) => p.toLowerCase())
);
const FORBIDDEN_PARTS = ["zyro", "password", "admin", "qwerty", "123456"];

export interface PasswordCheck {
  ok: boolean;
  problems: string[];
}

export function checkAdminPassword(password: string, email: string): PasswordCheck {
  const problems: string[] = [];
  const lower = password.toLowerCase();
  if (password.length < ADMIN_PASSWORD_MIN) problems.push(`Use at least ${ADMIN_PASSWORD_MIN} characters.`);
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) problems.push(`Use at most ${MAX_PASSWORD_BYTES} bytes (about ${MAX_PASSWORD_BYTES} characters).`);
  if (password !== password.trim()) problems.push("Do not start or end with a space.");
  const stripped = lower.replace(/[\d\W_]+$/g, "");
  if (COMMON.has(lower) || COMMON.has(stripped)) problems.push("This is a well-known password. Choose something nobody would guess.");
  if (PUBLIC_DEMO_PASSWORDS.some((p) => p.toLowerCase() === lower)) problems.push("This is the demo password. Choose a different one.");
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  if (local.length >= 4 && lower.includes(local)) problems.push("Do not use your email name in the password.");
  const part = FORBIDDEN_PARTS.find((p) => lower.includes(p));
  if (part) problems.push(`Do not build it around "${part}".`);
  if (new Set(password).size < 6) problems.push("Use at least 6 different characters.");
  return { ok: problems.length === 0, problems };
}
