import crypto from "node:crypto";
import { env } from "../../config/env";

/** The secret in an emailed link: 32 random bytes. Only its SHA-256 is ever stored. */
export const newLinkToken = () => crypto.randomBytes(32).toString("base64url");
export const hashLinkToken = (raw: string) => crypto.createHash("sha256").update(raw).digest("hex");

const STORE_ID = /^[a-z0-9]{10,40}$/;

/**
 * An address for an email: always on the configured web address (STOREFRONT_URL), never one taken from a
 * request. `storeId` is the shop the person came from, so the page can bring them back to it.
 */
export function emailedLink(path: string, rawToken: string, storeId?: string): string {
  const store = storeId && STORE_ID.test(storeId) ? `&store=${storeId}` : "";
  return `${env.storefrontUrl.replace(/\/+$/, "")}${path}?token=${rawToken}${store}`;
}
