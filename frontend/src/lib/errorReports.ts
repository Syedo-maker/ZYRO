import { ApiError, API_BASE_URL } from './apiClient'
import { findRoute } from './routeMap'
import { appPath } from './shopDomain'

/**
 * Tells ZYRO when a page breaks in someone's browser, so it is fixed without waiting for a complaint.
 * Only the error, the kind of page and the app version are sent: no address, no name, nothing typed.
 */
const MOST_PER_VISIT = 5
const sent = new Set<string>()

/** Not ours to fix: failed requests (the server knows), browser extensions, and errors with nothing in them. */
export function worthReporting(message: string, stack: string): boolean {
  return message !== '' && message !== 'Script error.' && !message.startsWith('ResizeObserver') && !/(chrome|moz|safari-web)-extension:/.test(stack)
}

export function reportError(error: unknown) {
  if (error instanceof ApiError || !import.meta.env.PROD) return
  const message = (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 300)
  const stack = error instanceof Error ? (error.stack ?? '').slice(0, 4000) : ''
  if (!worthReporting(message, stack) || sent.has(message) || sent.size >= MOST_PER_VISIT) return
  sent.add(message)
  const page = findRoute(appPath())?.entry.path ?? '/unknown'
  void fetch(`${API_BASE_URL}/client-errors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({ message, stack, page, appVersion: __APP_VERSION__ }),
  }).catch(() => undefined)
}

const RELOADED = 'zyro:reloaded-for-update'

export function watchForErrors() {
  window.addEventListener('error', (e) => reportError(e.error ?? e.message))
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason))
  // A tab left open while a new version went live asks for files that are gone: load the new version, once a minute at most.
  window.addEventListener('vite:preloadError', (e) => {
    try {
      if (Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) < 60_000) return
      sessionStorage.setItem(RELOADED, String(Date.now()))
    } catch {
      return // Without storage a reload could repeat for ever.
    }
    e.preventDefault()
    window.location.reload()
  })
}
