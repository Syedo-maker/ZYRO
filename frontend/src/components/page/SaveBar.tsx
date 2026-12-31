import { useEffect } from 'react'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'

/**
 * The one Save of a settings page, the last thing in its form. It appears when something has changed and stays in
 * sight at the bottom of the screen. While it shows, a link or closing the tab asks before the changes are lost.
 */
export function SaveBar({ changed, busy, error, onDiscard }: { changed: boolean; busy: boolean; error: string | null; onDiscard: () => void }) {
  useEffect(() => {
    if (!changed) return
    const onClose = (e: BeforeUnloadEvent) => e.preventDefault()
    const onLink = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href]')
      if (!link || link.getAttribute('target') === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (!window.confirm('Leave without saving your changes?')) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', onClose)
    document.addEventListener('click', onLink, true)
    return () => {
      window.removeEventListener('beforeunload', onClose)
      document.removeEventListener('click', onLink, true)
    }
  }, [changed])

  if (!changed) return null
  return (
    <div role="region" aria-label="Unsaved changes" className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[var(--z-sticky)] flex flex-col gap-3 rounded-2xl border border-border-input bg-surface p-3 pl-5 shadow-[var(--shadow-depth-md)] lg:bottom-4">
      {error && <Alert>{error}</Alert>}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">Unsaved changes</p>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={onDiscard}>Discard</Button>
          <Button type="submit" loading={busy}>Save</Button>
        </div>
      </div>
    </div>
  )
}
