import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

const KEY = 'zyro:cookie-notice'

function seen(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/**
 * A short notice about cookies and browser storage, shown once to visitors of the public pages and
 * storefronts. ZYRO uses only what it needs to work (a sign-in cookie, a guest cart id and a few
 * preferences: see the Privacy Policy, "Cookies and storage in your browser"), and nothing for
 * advertising or tracking, so there is nothing to accept or refuse: the notice informs, and OK hides
 * it. Merchants' own screens (the dashboard and the register) do not show it.
 */
export function CookieNotice() {
  const { pathname } = useLocation()
  const [hidden, setHidden] = useState(seen)
  const ref = useRef<HTMLElement>(null)
  const shown = !hidden && !pathname.startsWith('/admin') && !pathname.startsWith('/pos')

  // The notice floats over the bottom of the page. While it shows, the page gets the same space at
  // its end, so the last thing on a page (a footer button, say) can always be scrolled above it.
  useLayoutEffect(() => {
    const el = ref.current
    if (!shown || !el) return
    const body = document.body
    const before = body.style.paddingBottom
    const reserve = () => { body.style.paddingBottom = `${el.getBoundingClientRect().height + 24}px` }
    reserve()
    const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reserve)
    watcher?.observe(el)
    return () => {
      watcher?.disconnect()
      body.style.paddingBottom = before
    }
  }, [shown])

  if (!shown) return null

  function dismiss() {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      // Storage blocked: the notice simply comes back next visit.
    }
    setHidden(true)
  }

  return (
    <aside
      ref={ref}
      aria-label="Cookies"
      className="fixed bottom-4 left-4 right-20 z-40 flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3 text-xs text-text-secondary shadow-[var(--shadow-depth-md)] sm:right-auto sm:max-w-sm"
    >
      <p>
        We use only the cookies and storage ZYRO needs to work, such as keeping you signed in and your cart. No advertising or tracking.{' '}
        <Link to="/privacy#storage" className="text-text underline underline-offset-2">Details</Link>
      </p>
      <button
        type="button"
        onClick={dismiss}
        className="shrink-0 min-h-9 rounded-control border border-border-input px-3 font-semibold text-text hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        OK
      </button>
    </aside>
  )
}
