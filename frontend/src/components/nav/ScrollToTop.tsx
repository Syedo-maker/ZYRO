import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * A page opened from a link starts at the top. Without this a link kept the old page's scroll, so on a
 * phone a product tapped low on a shop's page opened with its "Back to <shop name>" off screen. Only a
 * new path counts: a filter that changes the ?query keeps the place, and the browser's back and
 * forward buttons (a "POP") keep the browser's own place.
 */
export function ScrollToTop() {
  const { pathname } = useLocation()
  const type = useNavigationType()
  const last = useRef(pathname)
  useEffect(() => {
    if (last.current === pathname) return
    last.current = pathname
    if (type !== 'POP') window.scrollTo(0, 0)
  }, [pathname, type])
  return null
}
