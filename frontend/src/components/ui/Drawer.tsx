import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

/**
 * The menu of a small screen: a panel from the left, the same on ZYRO's pages and in every shop. Built on
 * the native <dialog>, so the browser keeps the focus inside, closes it on Escape and gives the focus
 * back to the button that opened it. A press outside it closes it too, and so does following a link.
 */
export function Drawer({ id, open, label, onClose, children }: { id: string; open: boolean; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      id={id}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => (e.target === e.currentTarget || (e.target as Element).closest('a')) && onClose()}
      className="m-0 h-dvh max-h-none w-[min(24rem,88vw)] max-w-none border-r border-border bg-bg p-0 text-text backdrop:bg-black/60 motion-safe:open:animate-drawer-in"
    >
      {open && (
        <div className="flex min-h-full flex-col gap-8 px-5 pb-8 pt-2.5">
          <button type="button" onClick={onClose} aria-label="Close menu" className="-ml-2.5 grid h-11 w-11 place-items-center rounded-full hover:bg-subtle">
            <X aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
          </button>
          {children}
        </div>
      )}
    </dialog>
  )
}

/** A link in the drawer: large enough to read at arm's length and to hit with a thumb. */
export const DRAWER_LINK = 'flex min-h-12 items-center justify-between gap-4 border-b border-border py-2 font-serif text-3xl leading-none tracking-tight hover:text-brand-ink aria-[current]:text-brand-ink'
/** A quieter one under them. */
export const DRAWER_SMALL_LINK = 'inline-flex min-h-11 items-center text-sm font-semibold text-text-secondary hover:text-text'
