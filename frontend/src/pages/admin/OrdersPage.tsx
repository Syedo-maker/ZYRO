import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { MerchantStatusBadge } from '../../components/OrderStatusBadge'
import { Pagination } from '../../components/Pagination'
import { FilterTabs } from '../../components/page/FilterTabs'
import { PageHeader } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { FIELD, Input } from '../../components/ui/Input'
import { useToast } from '../../components/ui/useToast'
import { downloadFile } from '../../lib/download'
import { formatDate, formatMoney } from '../../lib/format'
import { canShip, paymentLabel } from '../../lib/orderStatus'
import { ORDER_TABS, orderTab } from '../../lib/orderTabs'
import { errorMessage, ordersApi, queryString, type BulkInput, type BulkResult } from '../../lib/ordersApi'
import { packingSlipsPath } from '../../lib/packingSlips'
import { useListSearch } from '../../lib/useListSearch'
import type { Order, SalesChannel } from '../../types/commerce'
import { NeedsPermission } from './NeedsPermission'

const PAGE_SIZE = 20
const SELECT = `h-11 border-border-input ${FIELD}`

const customerName = (o: Order) =>
  o.customer?.name ?? o.shippingName ?? o.customer?.email ?? o.guestEmail ?? (o.channel === 'pos' ? 'In-store sale' : 'No name')
const count = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`

/** What to do with the chosen orders, beside the choice itself. */
function BulkBar({ storeId, orders, tags, onDone, onClear }: { storeId: string; orders: Order[]; tags: string[]; onDone: () => void; onClear: () => void }) {
  const [open, setOpen] = useState<'ship' | 'tag' | null>(null)
  const [tag, setTag] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<BulkResult['failed']>([])
  const toast = useToast()
  const ready = orders.filter(canShip)
  const online = orders.filter((o) => o.channel === 'online')

  async function run(input: BulkInput, done: (n: number) => string) {
    setBusy(true)
    setError(null)
    try {
      const r = await ordersApi.bulk(storeId, input)
      if (r.done > 0) toast.success(done(r.done))
      setFailed(r.failed)
      if (r.failed.length === 0) {
        setOpen(null)
        setTag('')
        onDone()
      }
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  function close() {
    const changed = failed.length > 0
    setOpen(null)
    setFailed([])
    setError(null)
    if (changed) onDone()
  }

  return (
    <div role="group" aria-label="Chosen orders" className="flex flex-wrap items-center gap-2 border-b border-border p-3">
      <span className="mr-2 pl-1 text-sm font-medium" aria-live="polite">{count(orders.length)} chosen</span>
      <Button disabled={ready.length === 0} onClick={() => setOpen('ship')}>Mark as shipped</Button>
      {online.length > 0 && <Link to={packingSlipsPath(online.map((o) => o.id))} className={buttonStyles({ variant: 'secondary' })}>Print packing slips</Link>}
      <Button variant="secondary" onClick={() => setOpen('tag')}>Add tag</Button>
      <Button variant="ghost" onClick={onClear}>Clear</Button>

      <Dialog open={open !== null} onClose={close} title={open === 'tag' ? 'Add a tag' : `Mark ${count(ready.length)} as shipped?`}>
        {failed.length > 0 ? (
          <div className="flex flex-col gap-4 text-sm">
            <p>{count(failed.length)} could not be changed:</p>
            <ul role="list" className="flex max-h-60 flex-col gap-2 overflow-y-auto">
              {failed.map((f) => <li key={f.orderId}><span className="font-medium">#{f.orderNumber}</span> {f.reason}</li>)}
            </ul>
            <Button variant="secondary" className="self-end" onClick={close}>Close</Button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault()
              if (open === 'tag') void run({ action: 'add_tag', orderIds: orders.map((o) => o.id), tag: tag.trim() }, (n) => `Tag added to ${count(n)}.`)
              else void run({ action: 'ship', orderIds: ready.map((o) => o.id) }, (n) => `${count(n)} marked as shipped.`)
            }}
          >
            {open === 'tag' ? (
              <>
                <Input id="bulk-tag" label="Tag" list="order-tags" value={tag} maxLength={40} required onChange={(e) => setTag(e.target.value)} />
                <datalist id="order-tags">{tags.map((t) => <option key={t} value={t} />)}</datalist>
              </>
            ) : (
              <p className="text-sm text-text-secondary">
                Everything left in each order is sent, and customers with an email address are told.
                {ready.length < orders.length && ` The other ${orders.length - ready.length} cannot be shipped now.`}
              </p>
            )}
            {error && <Alert>{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close} disabled={busy}>Close</Button>
              <Button type="submit" loading={busy} disabled={open === 'tag' && !tag.trim()}>{open === 'tag' ? 'Add tag' : 'Mark as shipped'}</Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  )
}

function OrdersContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const { params, q, page, typed, setTyped, set, hrefFor } = useListSearch()
  const tab = orderTab(params.get('status'))
  const channel = (['online', 'pos'] as const).find((c) => c === params.get('channel'))
  const tag = params.get('tag') ?? ''
  const [list, setList] = useState<{ orders: Order[]; total: number } | null>(null)
  const [counts, setCounts] = useState<Partial<Record<string, number>>>({})
  const [tags, setTags] = useState<string[]>([])
  const [chosen, setChosen] = useState<string[]>([])
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const toast = useToast()
  const filters = queryString({ ...tab.filter, channel, tag, q })

  useEffect(() => {
    if (!storeId) return
    let current = true
    setChosen([])
    ordersApi
      .list(storeId, { ...tab.filter, channel, tag, q, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((r) => {
        if (!current) return
        setList({ orders: r.data, total: r.pagination.total })
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load your orders.')))
    return () => {
      current = false
    }
  }, [storeId, tab, channel, tag, q, page, attempt])

  useEffect(() => {
    if (!storeId) return
    let current = true
    Promise.all(ORDER_TABS.map((t) => ordersApi.list(storeId, { ...t.filter, channel, tag, q, limit: 1 })))
      .then((results) => current && setCounts(Object.fromEntries(ORDER_TABS.map((t, i) => [t.key, results[i].pagination.total]))))
      .catch(() => undefined) // the tabs simply show no numbers
    ordersApi.tags(storeId).then((r) => current && setTags(r.tags)).catch(() => undefined)
    return () => {
      current = false
    }
  }, [storeId, channel, tag, q, attempt])

  if (!activeStore || !storeId) return <p className="text-text-secondary">No store found for this account yet.</p>
  const filtered = Boolean(tab.key !== 'all' || channel || tag || q)
  const picked = list?.orders.filter((o) => chosen.includes(o.id)) ?? []
  const allPicked = Boolean(list?.orders.length) && picked.length === list?.orders.length

  async function exportCsv() {
    setExporting(true)
    try {
      await downloadFile(`/stores/${storeId}/orders/export${filters}`, 'orders')
    } catch (e) {
      toast.error(errorMessage(e, 'Could not export your orders.'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Orders">
        <Button variant="secondary" loading={exporting} disabled={!list?.total} onClick={() => void exportCsv()}>Export</Button>
        <Link to="/admin/orders/drafts" className={buttonStyles({ variant: 'secondary' })}>Drafts</Link>
        <Link to="/admin/orders/drafts/new" className={buttonStyles({ variant: picked.length > 0 ? 'secondary' : 'primary' })}>Create order</Link>
      </PageHeader>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <FilterTabs
          label="Order status"
          current={tab.key}
          tabs={ORDER_TABS.map((t) => ({ key: t.key, label: t.label, count: counts[t.key], to: hrefFor({ status: t.key === 'all' ? '' : t.key }) }))}
        />
        {picked.length > 0 ? (
          <BulkBar storeId={storeId} orders={picked} tags={tags} onDone={() => setAttempt((n) => n + 1)} onClear={() => setChosen([])} />
        ) : (
          <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row">
            <input
              type="search"
              aria-label="Search orders"
              placeholder="Order number, name, phone, email or tracking number"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className={`h-11 min-w-0 shrink-0 border-border-input sm:flex-1 ${FIELD}`}
            />
            <select aria-label="Sales channel" value={channel ?? ''} onChange={(e) => set({ channel: e.target.value as SalesChannel | '' })} className={SELECT}>
              <option value="">Online and in-store</option>
              <option value="online">Online</option>
              <option value="pos">In-store</option>
            </select>
            {(tags.length > 0 || tag) && (
              <select aria-label="Tag" value={tag} onChange={(e) => set({ tag: e.target.value })} className={`${SELECT} sm:max-w-48`}>
                <option value="">Any tag</option>
                {[...new Set([...(tag ? [tag] : []), ...tags])].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            )}
          </div>
        )}

        {error ? (
          <div className="p-5">
            <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        ) : list === null ? (
          <div className="flex justify-center py-12"><Spinner label="Loading orders" /></div>
        ) : list.orders.length === 0 ? (
          <p className="px-5 py-12 text-center text-text-secondary">
            {filtered ? 'No orders match these filters.' : 'No orders yet. They appear here as customers buy.'}
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className="w-12">
                  <label className="grid h-11 cursor-pointer place-items-center">
                    <span className="sr-only">Choose every order on this page</span>
                    <input type="checkbox" checked={allPicked} onChange={() => setChosen(allPicked ? [] : list.orders.map((o) => o.id))} className="h-4 w-4 accent-brand-ink" />
                  </label>
                </th>
                <th scope="col" className="py-2.5 pr-3 font-medium">Order</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium sm:table-cell">Customer</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium md:table-cell">Date</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium lg:table-cell">Payment</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Total</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                <th scope="col" className="hidden w-10 sm:table-cell"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {list.orders.map((o) => (
                // The whole row is the link: its ::after covers the row, so there is one link to tab to. The checkbox sits above it.
                <tr key={o.id} className="relative border-t border-border hover:bg-subtle has-[a:focus-visible]:bg-subtle">
                  <td className="relative z-10">
                    <label className="grid h-14 cursor-pointer place-items-center">
                      <span className="sr-only">Choose order #{o.orderNumber}</span>
                      <input type="checkbox" checked={chosen.includes(o.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, o.id] : chosen.filter((id) => id !== o.id))} className="h-4 w-4 accent-brand-ink" />
                    </label>
                  </td>
                  <td className="py-3.5 pr-3">
                    <Link
                      to={`/admin/orders/${o.id}`}
                      state={{ list: params.toString() }}
                      className="font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                    >
                      #{o.orderNumber}
                    </Link>
                    <span className="block max-w-[6.5rem] truncate text-text-secondary sm:hidden">{customerName(o)}</span>
                  </td>
                  <td className="hidden max-w-[16rem] px-3 py-3.5 sm:table-cell">
                    <span className="block truncate">{customerName(o)}</span>
                    {(o.tags?.length ?? 0) > 0 && (
                      <span className="mt-1 flex gap-1 overflow-hidden">
                        {o.tags!.slice(0, 2).map((t) => <Badge key={t} tone="neutral">{t}</Badge>)}
                      </span>
                    )}
                  </td>
                  <td className="hidden whitespace-nowrap px-3 py-3.5 text-text-secondary md:table-cell">{formatDate(o.createdAt)}</td>
                  <td className="hidden whitespace-nowrap px-3 py-3.5 text-text-secondary lg:table-cell">{paymentLabel(o)}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-right font-medium tabular-nums">{formatMoney(o.total, o.currency)}</td>
                  <td className="px-3 py-3.5"><MerchantStatusBadge order={o} /></td>
                  <td className="hidden pr-3 text-text-muted sm:table-cell"><ChevronRight aria-hidden="true" className="ml-auto h-4 w-4" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {list && !error && <Pagination page={page} pageCount={Math.ceil(list.total / PAGE_SIZE)} hrefFor={(p) => hrefFor({ page: p === 1 ? '' : String(p) })} />}
    </div>
  )
}

/** Only for someone with orders_write; anyone else sees just the page's title and what is missing. */
export function OrdersPage() {
  return (
    <NeedsPermission permission="orders_write" title="Orders" what="Orders need the Orders permission">
      <OrdersContent />
    </NeedsPermission>
  )
}
