import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/** Finds the place a #link names, waiting a moment for a page whose code or content is still arriving. */
function scrollToHash(hash: string): () => void {
  let frame = 0
  const until = Date.now() + 3000
  const look = () => {
    const el = document.getElementById(decodeURIComponent(hash.slice(1)))
    if (el) el.scrollIntoView()
    else if (Date.now() < until) frame = requestAnimationFrame(look)
  }
  look()
  return () => cancelAnimationFrame(frame)
}

/**
 * A page opened from a link starts at the top, or at the part its #link names ("Pricing" in the header,
 * from any page). Without this a link kept the old page's scroll, so on a phone a product tapped low on a
 * shop's page opened with its way back off screen. Only a new path counts: a filter that changes the
 * ?query keeps the place, and the browser's back and forward buttons (a "POP") keep the browser's own.
 */
export function ScrollToTop() {
  const { pathname, hash, key } = useLocation()
  const type = useNavigationType()
  const last = useRef<string | null>(null)
  useEffect(() => {
    const first = last.current === null
    const moved = !first && last.current !== pathname
    last.current = pathname
    if (type === 'POP' && !first) return
    if (hash) return scrollToHash(hash)
    if (moved) window.scrollTo(0, 0)
    // The key: pressing the same #link again goes there again.
  }, [pathname, hash, key, type])
  return null
}
