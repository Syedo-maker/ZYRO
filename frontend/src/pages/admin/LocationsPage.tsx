import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../context/AuthContext'
import { PageHeader } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { errorMessage } from '../../lib/ordersApi'
import { MAY_STOCK } from '../../lib/permissions'
import { locationsApi, type StockLocation } from '../../lib/stockApi'
import { NeedsPermission } from './NeedsPermission'

function LocationsContent() {
  const storeId = useAuth().activeStore!.id
  const toast = useToast()
  const [list, setList] = useState<StockLocation[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** The one being named; `null` inside for a new one. */
  const [naming, setNaming] = useState<{ location: StockLocation | null; name: string; error: string | null } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => locationsApi.list(storeId).then(setList).catch((e) => setError(errorMessage(e, 'Could not load your locations.'))), [storeId])
  useEffect(() => void load(), [load])

  async function act(action: () => Promise<unknown>, done: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
      toast.success(done)
      await load()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  async function saveName(e: FormEvent) {
    e.preventDefault()
    if (!naming) return
    const name = naming.name.trim()
    setBusy(true)
    try {
      if (naming.location) await locationsApi.update(storeId, naming.location.id, { name })
      else await locationsApi.create(storeId, name)
      setNaming(null)
      toast.success(`Saved ${name}.`)
      await load()
    } catch (err) {
      setNaming({ ...naming, error: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageHeader title="Locations">
        <Button onClick={() => setNaming({ location: null, name: '', error: null })}>Add location</Button>
      </PageHeader>
      {error && <Alert>{error}</Alert>}
      {list === null ? (
        !error && <div className="flex justify-center py-12"><Spinner label="Loading locations" /></div>
      ) : (
        <ul role="list" className="divide-y divide-border rounded-2xl border border-border bg-surface text-sm">
          {list.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-3.5">
              <span className="min-w-0 flex-1 basis-48">
                <span className="block break-words font-medium">{l.name}</span>
                <span className="text-text-secondary">{l.units.toLocaleString()} in stock{l.isDefault && '. Online orders and the register sell from here.'}</span>
              </span>
              {!l.isDefault && <button type="button" disabled={busy} className={rowActionStyles()} aria-label={`Sell from ${l.name}`} onClick={() => void act(() => locationsApi.update(storeId, l.id, { isDefault: true }), `Orders are now served from ${l.name}.`)}>Sell from here</button>}
              <button type="button" disabled={busy} className={rowActionStyles()} aria-label={`Rename ${l.name}`} onClick={() => setNaming({ location: l, name: l.name, error: null })}>Rename</button>
              {!l.isDefault && <button type="button" disabled={busy} className={rowActionStyles('danger')} aria-label={`Delete ${l.name}`} onClick={() => void act(() => locationsApi.remove(storeId, l.id), `Deleted ${l.name}.`)}>Delete</button>}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={naming !== null} onClose={() => setNaming(null)} title={naming?.location ? 'Rename location' : 'Add a location'}>
        {naming && (
          <form className="flex flex-col gap-5" onSubmit={(e) => void saveName(e)}>
            <Input id="location-name" label="Name" required autoFocus maxLength={60} placeholder="Warehouse" value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value, error: null })} error={naming.error ?? undefined} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setNaming(null)} disabled={busy}>Cancel</Button>
              <Button type="submit" loading={busy}>{naming.location ? 'Rename' : 'Add location'}</Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  )
}

/** Where the shop keeps its goods. */
export function LocationsPage() {
  return (
    <NeedsPermission permission={MAY_STOCK} title="Locations" what="Locations need the Inventory or Products permission">
      <LocationsContent />
    </NeedsPermission>
  )
}
