import { useCallback, useEffect, useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { formatDateTime } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { shopDataApi, type ActivityLine } from '../../lib/shopDataApi'
import { OwnerOnly } from './OwnerOnly'

function Activity({ storeId }: { storeId: string }) {
  const [lines, setLines] = useState<ActivityLine[] | null>(null)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    async (before?: string) => {
      setBusy(true)
      setError(null)
      try {
        const page = await shopDataApi.activity(storeId, before)
        setLines((cur) => (before ? [...(cur ?? []), ...page.data] : page.data))
        setMore(page.more)
      } catch (e) {
        setError(errorMessage(e, 'Could not load the activity.'))
      } finally {
        setBusy(false)
      }
    },
    [storeId]
  )
  useEffect(() => {
    void load()
  }, [load])

  return (
    <>
      {error && <Alert>{error}</Alert>}
      {!lines ? (
        !error && <Spinner label="Loading the activity" />
      ) : lines.length === 0 ? (
        <p className="text-text-secondary">Changes you and your team make will show here.</p>
      ) : (
        <ul aria-label="Activity" className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {lines.map((l) => (
            <li key={l.id} className="flex flex-col gap-x-6 gap-y-0.5 px-5 py-3 text-sm sm:flex-row sm:justify-between">
              <span className="min-w-0 break-words"><b className="font-semibold">{l.who}</b> {l.what}</span>
              <time dateTime={l.createdAt} className="shrink-0 text-text-secondary">{formatDateTime(l.createdAt)}</time>
            </li>
          ))}
        </ul>
      )}
      {more && lines && <Button variant="secondary" className="self-start" loading={busy} onClick={() => void load(lines.at(-1)!.id)}>Show more</Button>}
    </>
  )
}

/** Who changed what in the shop, newest first. */
export function ActivityPage() {
  return <OwnerOnly title="Activity">{(shop) => <Activity key={shop.id} storeId={shop.id} />}</OwnerOnly>
}
