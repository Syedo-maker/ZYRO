/**
 * A shop on its own domain. There the shop's pages have short addresses (https://yourshop.com/products), while the
 * app goes on using the ones it has everywhere (/store/your-shop/products): the router translates between the two
 * (components/ShopRouter.tsx), so no page needs to know. Everything that is not this shop's lives on ZYRO's own site.
 */

export interface OwnDomain {
  id: string
  slug: string
  /** ZYRO's own web address. */
  site: string
}

let own: OwnDomain | null = null

/** The shop whose own domain this page was opened on, or null on ZYRO's site. */
export const ownDomain = () => own
export const setOwnDomain = (shop: OwnDomain | null) => {
  own = shop
}

/** An order's tracking page is the same address on both. */
const SHARED = /^\/track(\/|$)/
const shopPart = (path: string, shop: OwnDomain) => {
  const [, first, name] = path.split('/', 3)
  return first === 'store' && (name === shop.slug || name === shop.id) ? `/store/${name}` : null
}

/** From the address bar to the app: "/products" is "/store/your-shop/products". */
export function innerPath(path: string, shop: OwnDomain): string {
  if (SHARED.test(path) || shopPart(path, shop)) return path
  return `/store/${shop.slug}${path === '/' ? '' : path}`
}

/** From the app to the address bar. An address outside the shop becomes a whole one, on ZYRO's site. */
export function outerPath(path: string, shop: OwnDomain): string {
  if (SHARED.test(path)) return path
  const part = shopPart(path, shop)
  return part ? path.slice(part.length) || '/' : `${shop.site}${path}`
}

/** The path of this page as the app knows it. */
export const appPath = () => (own ? innerPath(window.location.pathname, own) : window.location.pathname)

/** The shop's home as a whole address: for search engines, which need one. */
export const shopHomeUrl = (slug: string) => (own ? window.location.origin : `${window.location.origin}/store/${slug}`)

/** Names that are ZYRO's for certain. On any other, the app asks once whose it is. */
export function isZyroHost(host: string, site: string | undefined): boolean {
  if (/^(localhost|127\.0\.0\.1|\[::1\])$|\.vercel\.app$/.test(host)) return true
  try {
    return site !== undefined && new URL(site).hostname === host
  } catch {
    return false
  }
}

const KEY = 'zyro-domain'
type Answer = (OwnDomain & { live: boolean }) | 'zyro'

async function ask(host: string): Promise<Answer> {
  const res = await fetch(`/api/v1/stores/by-domain/${host}`)
  if (res.status === 404) return 'zyro'
  if (!res.ok) throw new Error(`by-domain: ${res.status}`)
  return (await res.json()) as Answer
}

/**
 * Whose site this is, before anything is drawn. A visitor's second visit uses the last answer at once and checks it
 * behind their back. Rejects when there is no answer at all.
 */
export async function findOwnDomain(): Promise<OwnDomain | null> {
  const { hostname, pathname, search, hash } = window.location
  if (isZyroHost(hostname, import.meta.env.VITE_SITE_URL)) return null
  const read = () => {
    try {
      return window.localStorage.getItem(KEY)
    } catch {
      return null
    }
  }
  const write = (text: string) => {
    try {
      window.localStorage.setItem(KEY, text)
    } catch {
      // Blocked storage: it is asked again next time.
    }
  }
  const settle = (answer: Answer): OwnDomain | null | Promise<never> => {
    if (answer === 'zyro') return null
    if (answer.live) return answer
    // The plan no longer includes a domain: the shop is at its ZYRO address.
    window.location.replace(`${answer.site}/store/${answer.slug}${pathname === '/' ? '' : pathname}${search}${hash}`)
    return new Promise(() => undefined)
  }
  const known = read()
  const fresh = ask(hostname).then((answer) => {
    write(JSON.stringify(answer))
    return answer
  })
  if (!known) return settle(await fresh)
  fresh.then((answer) => JSON.stringify(answer) !== known && window.location.reload(), () => undefined)
  return settle(JSON.parse(known) as Answer)
}
