import { Prisma } from "@prisma/client";

/**
 * Demo stores (2026-10-22), made by scripts/demo-product-scout.ts so Product Scout can be shown on a
 * development machine. Every demo store's slug starts with this prefix, and its owners' emails end in
 * DEMO_EMAIL_DOMAIN; nobody can register a slug with the prefix (auth.validation.ts). Their orders are
 * kept out of everything platform-wide (Trend Scout, Product Scout's live figures, the platform page,
 * the Growth Advisor run, the shop directory), so a demo can never move a real figure.
 */
export const DEMO_SLUG_PREFIX = "demo-scout-";
export const DEMO_EMAIL_DOMAIN = "demo.zyro.local";

export const isDemoSlug = (slug: string | null | undefined): boolean => !!slug && slug.startsWith(DEMO_SLUG_PREFIX);

/**
 * The one demo store the public shop directory lists, clearly marked as a demo and after every real
 * shop, so a first-time shopper has a shop to try (owner's decision, 2026-12-08). Every other demo
 * store stays out of the directory.
 */
export const DEFAULT_SHOWCASE_SLUG = "demo-scout-video-showcase";

/**
 * DIRECTORY_SHOWCASE_DEMO_SLUG: unset means the default showcase store, "off" or empty means no demo
 * store at all, and anything else must be a demo store's address (a real shop can never be named).
 */
export function showcaseSlugFrom(value: string | undefined): string | null {
  if (value === undefined) return DEFAULT_SHOWCASE_SLUG;
  const slug = value.trim();
  if (slug === "" || slug.toLowerCase() === "off") return null;
  return isDemoSlug(slug) ? slug : null;
}

/** Prisma filter on Tenant: real stores only. */
export const notDemoTenant: Prisma.TenantWhereInput = { NOT: { slug: { startsWith: DEMO_SLUG_PREFIX } } };

/** SQL condition on a Tenant alias, for raw queries: `t` is not a demo store. */
export const sqlNotDemo = (alias: string) => Prisma.sql`${Prisma.raw(`"${alias}"."slug"`)} NOT LIKE ${`${DEMO_SLUG_PREFIX}%`}`;
/** SQL condition on a Tenant alias: `t` is a demo store. */
export const sqlIsDemo = (alias: string) => Prisma.sql`${Prisma.raw(`"${alias}"."slug"`)} LIKE ${`${DEMO_SLUG_PREFIX}%`}`;
