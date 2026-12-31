import { useEffect, useState, type ReactNode, type RefObject } from 'react'

/**
 * On a phone, "Add to cart" stays in reach: once the page's own button (`watch`) has scrolled out of sight, the
 * same button waits at the bottom of the screen with the product's name and price. The chat button and
 * the messages move up by --dock while it shows, so nothing covers anything.
 */
export function BuyBar({ watch, title, price, children }: { watch: RefObject<HTMLElement | null>; title: string; price: ReactNode; children: ReactNode }) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    // Only once it is above the screen: on the way down to it, it is about to appear anyway.
    const look = () => setShown(Boolean(watch.current && watch.current.getBoundingClientRect().bottom < 0))
    look()
    window.addEventListener('scroll', look, { passive: true })
    return () => window.removeEventListener('scroll', look)
  }, [watch])
  useEffect(() => {
    if (!shown || !window.matchMedia('(max-width: 639px)').matches) return
    document.body.style.setProperty('--dock', '4.5rem')
    return () => void document.body.style.removeProperty('--dock')
  }, [shown])

  if (!shown) return null
  return (
    <div role="region" aria-label="Add to cart" className="fixed inset-x-0 bottom-0 z-[var(--z-sticky)] flex min-h-18 items-center gap-4 border-t border-border bg-surface px-4 pb-[env(safe-area-inset-bottom)] sm:hidden">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{title}</p>
        {price}
      </div>
      {children}
    </div>
  )
}
