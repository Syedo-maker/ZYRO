import { useState, type ReactNode } from 'react'
import { BrowserRouter, UNSAFE_createBrowserHistory as createBrowserHistory, unstable_HistoryRouter as HistoryRouter } from 'react-router-dom'
import { innerPath, outerPath, ownDomain } from '../lib/shopDomain'

type History = ReturnType<typeof createBrowserHistory>
type To = Parameters<History['push']>[0]

/** The browser's history with the shop's short addresses in the address bar and the app's own ones inside. */
function shopHistory(): History {
  const real = createBrowserHistory({ v5Compat: true })
  const inside = (location: History['location']) => ({ ...location, pathname: innerPath(location.pathname, ownDomain()!) })
  /** A path on this site, or a whole address on ZYRO's. */
  const outside = (to: To): string => {
    const { pathname = '/', search = '', hash = '' } = typeof to === 'string' ? new URL(to, window.location.origin) : to
    return `${outerPath(pathname, ownDomain()!)}${search}${hash}`
  }
  const go = (to: To, stay: (path: string) => void, leave: (url: string) => void) => {
    const path = outside(to)
    if (path.startsWith('/')) stay(path)
    else leave(path)
  }
  return {
    get action() {
      return real.action
    },
    get location() {
      return inside(real.location)
    },
    createHref: outside,
    createURL: (to) => new URL(outside(to), window.location.origin),
    encodeLocation: (to) => real.encodeLocation(to),
    push: (to, state) => go(to, (path) => real.push(path, state), (url) => window.location.assign(url)),
    replace: (to, state) => go(to, (path) => real.replace(path, state), (url) => window.location.replace(url)),
    go: (n) => real.go(n),
    listen: (tell) => real.listen((update) => tell({ ...update, location: inside(update.location) })),
  }
}

/** The app's router, also on a shop's own domain (lib/shopDomain.ts). */
export function ShopRouter({ children }: { children: ReactNode }) {
  const [history] = useState(() => (ownDomain() ? shopHistory() : null))
  return history ? <HistoryRouter history={history}>{children}</HistoryRouter> : <BrowserRouter>{children}</BrowserRouter>
}
