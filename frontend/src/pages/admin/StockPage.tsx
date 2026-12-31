import { useEffect, useState, type FormEvent } from 'react'
import { smallPhoto } from '../../components/storefront/ProductPhoto'
import { Link } from 'react-router-dom'
import { ImageIcon } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Pagination } from '../../components/Pagination'
import { FilterTabs } from '../../components/page/FilterTabs'
import { PageHeader } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonStyles, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FIELD, Input } from '../../components/ui/Input'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { errorMessage } from '../../lib/ordersApi'
import { MAY_STOCK } from '../../lib/permissions'
import { locationsApi, STOCK_REASONS, stockApi, type StockList, type StockLocation, type StockReason, type StockRow } from '../../lib/stockApi'
import { useListSearch } from '../../lib/useListSearch'
import { NeedsPermission } from './NeedsPermission'

const PAGE_SIZE = 50
const SELECT = `h-11 w-full border-border-input ${FIELD}`
const nameOf = (r: StockRow) => (r.variantTitle ? `${r.title} (${r.variantTitle})` : r.title)
/** For these the owner says how many, and the stock goes up or down by that. */
const HOW_MANY: Partial<Record<StockReason, { label: string; sign: 1 | -1 }>> = {
  received: { label: 'How many came in', sign: 1 },
  damaged: { label: 'How many were damaged', sign: -1 },
  lost: { label: 'How many were lost', sign: -1 },
  given_away: { label: 'How many were given away', sign: -1 },
}

/** A new count with its reason, and when to call this item low. */
function ChangeDialog({ storeId, row, list, onClose, onDone }: { storeId: string; row: StockRow; list: StockList; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState<StockReason>('received')
  const [number, setNumber] = useState('')
  const [note, setNote] = useState('')
  const [lowAt, setLowAt] = useState(row.lowAt === null ? '' : String(row.lowAt))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const by = HOW_MANY[reason]
  const typed = number.trim() === '' ? null : Number(number)
  const after = typed === null ? row.quantity : by ? row.quantity + by.sign * typed : typed
  const newLow = lowAt.trim() === '' ? null : Number(lowAt)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (after < 0) return setError(`There are only ${row.quantity}.`)
    const item = { productId: row.productId, variantId: row.variantId }
    setBusy(true)
    setError(null)
    try {
      // A change is sent as a change, so something sold in the meantime is not put back.
      if (after !== row.quantity) await stockApi.adjust(storeId, { locationId: list.location.id, reason, note: note.trim() || undefined, items: [by ? { ...item, by: by.sign * typed! } : { ...item, set: after }] })
      if (newLow !== row.lowAt) await stockApi.setLowAt(storeId, { ...item, locationId: list.location.id, lowAt: newLow })
      toast.success(`Saved ${nameOf(row)}.`)
      onDone()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={onClose} title={nameOf(row)}>
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="stock-reason" className="text-sm font-medium">What happened</label>
          <select id="stock-reason" value={reason} onChange={(e) => { setReason(e.target.value as StockReason); setNumber('') }} className={SELECT}>
            {STOCK_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        <div>
          <Input id="stock-number" label={by ? by.label : 'How many there are now'} type="number" min={0} step={1} inputMode="numeric" autoFocus value={number} onChange={(e) => setNumber(e.target.value)} />
          <p className="mt-1.5 text-sm tabular-nums text-text-secondary" aria-live="polite">{row.quantity} now{typed !== null && after !== row.quantity ? `, ${after} after saving` : ''}</p>
        </div>
        <Input id="stock-note" label="Note (optional)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        <Input id="stock-low" label="Call it low at" type="number" min={0} step={1} inputMode="numeric" placeholder={String(list.usualLowAt)} value={lowAt} onChange={(e) => setLowAt(e.target.value)} />
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={after === row.quantity && newLow === row.lowAt}>Save</Button>
        </div>
      </form>
    </Dialog>
  )
}

function MoveDialog({ storeId, row, from, locations, onClose, onDone }: { storeId: string; row: StockRow; from: string; locations: StockLocation[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const others = locations.filter((l) => l.id !== from)
  const [to, setTo] = useState(others[0].id)
  const [number, setNumber] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await stockApi.transfer(storeId, { fromLocationId: from, toLocationId: to, items: [{ productId: row.productId, variantId: row.variantId, quantity: Number(number) }] })
      toast.success(`Moved ${number} to ${others.find((l) => l.id === to)!.name}.`)
      onDone()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Move ${nameOf(row)}`}>
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5">
        <Input id="move-number" label={`How many, of ${row.quantity}`} type="number" required min={1} max={row.quantity} step={1} inputMode="numeric" autoFocus value={number} onChange={(e) => setNumber(e.target.value)} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="move-to" className="text-sm font-medium">To</label>
          <select id="move-to" value={to} onChange={(e) => setTo(e.target.value)} className={SELECT}>
            {others.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" loading={busy}>Move</Button>
        </div>
      </form>
    </Dialog>
  )
}

function StockContent() {
  const storeId = useAuth().activeStore!.id
  const { params, q, page, typed, setTyped, set, hrefFor } = useListSearch()
  const state = (['low', 'out'] as const).find((s) => s === params.get('state'))
  const location = params.get('location') ?? ''
  const [list, setList] = useState<StockList | null>(null)
  const [locations, setLocations] = useState<StockLocation[]>([])
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState<{ what: 'change' | 'move'; row: StockRow } | null>(null)

  useEffect(() => {
    let current = true
    stockApi
      .list(storeId, { q, state, location, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((r) => {
        if (!current) return
        setList(r)
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load your stock.')))
    return () => {
      current = false
    }
  }, [storeId, q, state, location, page, attempt])

  useEffect(() => {
    locationsApi.list(storeId).then(setLocations).catch(() => undefined)
  }, [storeId, attempt])

  function done() {
    setOpen(null)
    setAttempt((n) => n + 1)
  }
  const historyOf = (r: StockRow) => `/admin/stock/history?variant=${encodeURIComponent(r.variantId)}`

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Stock">
        <Link to="/admin/stock/locations" className={buttonStyles({ variant: 'secondary' })}>Locations</Link>
        <Link to="/admin/stock/history" className={buttonStyles({ variant: 'secondary' })}>History</Link>
      </PageHeader>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <FilterTabs
          label="Stock"
          current={state ?? 'all'}
          tabs={([['all', 'All'], ['low', 'Low'], ['out', 'Sold out']] as const).map(([key, label]) => ({ key, label, count: list?.counts[key], to: hrefFor({ state: key === 'all' ? '' : key }) }))}
        />
        <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row">
          <input type="search" aria-label="Search stock" placeholder="Product, option or SKU" value={typed} onChange={(e) => setTyped(e.target.value)} className={`h-11 min-w-0 shrink-0 border-border-input sm:flex-1 ${FIELD}`} />
          {locations.length > 1 && (
            <select aria-label="Location" value={location || locations.find((l) => l.isDefault)?.id} onChange={(e) => set({ location: locations.find((l) => l.id === e.target.value)?.isDefault ? '' : e.target.value })} className={`h-11 border-border-input ${FIELD}`}>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          )}
        </div>

        {error ? (
          <div className="p-5"><LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /></div>
        ) : list === null ? (
          <div className="flex justify-center py-12"><Spinner label="Loading stock" /></div>
        ) : list.data.length === 0 ? (
          <p className="px-5 py-12 text-center text-text-secondary">
            {q ? `Nothing matches "${q}".` : state === 'low' ? 'Nothing is running low.' : state === 'out' ? 'Nothing is sold out.' : 'No products yet.'}
          </p>
        ) : (
          <table className="w-full text-left text-sm" aria-label={`Stock at ${list.location.name}`}>
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className="py-2.5 pl-4 pr-3 font-medium">Product</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium lg:table-cell">SKU</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Stock</th>
                <th scope="col" className="py-2.5 pl-3 pr-4"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((r) => (
                <tr key={r.variantId} className="border-t border-border">
                  <td className="w-full max-w-0 py-2.5 pl-4 pr-3">
                    <div className="flex items-center gap-3">
                      <span className="hidden h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md bg-subtle text-text-muted sm:grid">
                        {r.image ? <img src={smallPhoto(r.image)} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageIcon aria-hidden="true" className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{r.title}</span>
                        {r.variantTitle && <span className="block truncate text-text-secondary">{r.variantTitle}</span>}
                      </span>
                    </div>
                  </td>
                  <td className="hidden max-w-40 truncate px-3 py-2.5 text-text-secondary lg:table-cell">{r.sku}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    {r.state !== 'ok' && <span className="mr-2 hidden sm:inline"><Badge tone={r.state === 'out' ? 'danger' : 'warning'}>{r.state === 'out' ? 'Sold out' : 'Low'}</Badge></span>}
                    <span className={`font-medium tabular-nums ${r.state === 'out' ? 'text-danger' : r.state === 'low' ? 'max-sm:text-warning' : ''}`}>{r.quantity}</span>
                  </td>
                  <td className="py-2.5 pl-3 pr-4">
                    <div className="flex items-center justify-end gap-x-4">
                      <button type="button" className={rowActionStyles()} aria-label={`Change ${nameOf(r)}`} onClick={() => setOpen({ what: 'change', row: r })}>Change</button>
                      {locations.length > 1 && <button type="button" className={rowActionStyles()} aria-label={`Move ${nameOf(r)}`} disabled={r.quantity < 1} onClick={() => setOpen({ what: 'move', row: r })}>Move</button>}
                      <Link to={historyOf(r)} aria-label={`History of ${nameOf(r)}`} className={`${rowActionStyles()} hidden items-center sm:inline-flex`}>History</Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {list && !error && <Pagination page={page} pageCount={Math.ceil(list.pagination.total / PAGE_SIZE)} hrefFor={(p) => hrefFor({ page: p === 1 ? '' : String(p) })} />}
      {open?.what === 'change' && list && <ChangeDialog storeId={storeId} row={open.row} list={list} onClose={() => setOpen(null)} onDone={done} />}
      {open?.what === 'move' && list && <MoveDialog storeId={storeId} row={open.row} from={list.location.id} locations={locations} onClose={() => setOpen(null)} onDone={done} />}
    </div>
  )
}

/** What there is of everything the shop sells, one row an option. */
export function StockPage() {
  return (
    <NeedsPermission permission={MAY_STOCK} title="Stock" what="Stock needs the Inventory or Products permission">
      <StockContent />
    </NeedsPermission>
  )
}
