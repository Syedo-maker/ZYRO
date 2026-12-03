import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encrypts the two-step login secret before it is stored (AES-256-GCM, a fresh 12-byte nonce each
 * time, the tag checked on reading). The key is TWO_FACTOR_KEY: 32 random bytes, written as base64.
 * Stored as "v1.<nonce>.<tag>.<ciphertext>", all base64url.
 */
const VERSION = "v1";

export function parseKey(base64: string | undefined): Buffer | null {
  if (!base64) return null;
  const key = Buffer.from(base64.trim(), "base64");
  return key.length === 32 ? key : null;
}

export function seal(plain: string, key: Buffer): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, nonce.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function open(sealed: string, key: Buffer): string {
  const [version, nonce, tag, body] = sealed.split(".");
  if (version !== VERSION || !nonce || !tag || body === undefined) throw new Error("unknown secret format");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(nonce, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}
