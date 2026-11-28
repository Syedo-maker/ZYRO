/**
 * A store's web address (its "slug", as in /s/your-shop). The server accepts 3 to 50 lowercase letters,
 * digits and dashes (backend/src/modules/auth/auth.validation.ts); these helpers only produce that.
 */

export const SLUG_MIN = 3
export const SLUG_MAX = 50
export const SLUG_PATTERN = /^[a-z0-9-]{3,50}$/

/** From a store name: "Café Lahore & Co." becomes "cafe-lahore-co". */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents off: é -> e
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-') // anything else, spaces included, becomes one dash
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, '')
}

/** While the owner types in the address field: lower case, spaces as dashes, nothing unsafe. Dashes at the ends stay, so typing "my-" works. */
export function cleanSlugInput(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, SLUG_MAX)
}

export const isValidSlug = (slug: string) => SLUG_PATTERN.test(slug)

/** The link the store will have, on this site. */
export const storeLink = (origin: string, slug: string) => `${origin.replace(/\/+$/, '')}/s/${slug}`
