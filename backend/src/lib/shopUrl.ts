import type { PlanTier } from "@prisma/client";
import { env } from "../config/env";
import { effectiveTier, PLANS } from "./plans";

/** ZYRO's own web address, without a slash at the end. */
export const siteUrl = () => env.storefrontUrl.replace(/\/+$/, "");

/** What `shopUrl` needs to know about a shop: `select: { ...SHOP_URL_FIELDS }`. */
export const SHOP_URL_FIELDS = { slug: true, customDomain: true, domainReadyAt: true, plan: true, planExpiresAt: true, planProvisional: true } as const;
export interface ShopAddress {
  slug: string;
  customDomain: string | null;
  domainReadyAt: Date | null;
  plan: PlanTier;
  planExpiresAt: Date | null;
  planProvisional: boolean;
}

/** The shop's own domain while it works and the plan includes it, or null: then the shop is at its ZYRO address. */
export const liveDomain = (shop: ShopAddress) => (shop.customDomain && shop.domainReadyAt && PLANS[effectiveTier(shop)].customDomain ? shop.customDomain : null);

/** The site customers of this shop are on: its own, or ZYRO's. */
export function shopSite(shop: ShopAddress): string {
  const domain = liveDomain(shop);
  return domain ? `https://${domain}` : siteUrl();
}

/** Where customers find the shop, or a page of it: `shopUrl(shop, "/cart")`. The one place such a link is made. */
export const shopUrl = (shop: ShopAddress, path = "") => `${shopSite(shop)}${liveDomain(shop) ? "" : `/store/${shop.slug}`}${path}`;
