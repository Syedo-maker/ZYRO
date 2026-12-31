import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { CustomerDialog } from '../../components/CustomerDialog'
import { MerchantStatusBadge } from '../../components/OrderStatusBadge'
import { WhatsAppButton } from '../../components/WhatsAppButton'
import { ExportButton } from '../../components/page/ExportButton'
import { PageHeader, Panel } from '../../components/page/PageHeader'
import { TagsPanel } from '../../components/page/TagsPanel'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FIELD } from '../../components/ui/Input'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { ApiError } from '../../lib/apiClient'
import { customersApi } from '../../lib/customersApi'
import { countryName, formatDate, formatMoney } from '../../lib/format'
import { errorMessage, ordersApi } from '../../lib/ordersApi'
import type { Order } from '../../types/commerce'
import type { Customer, CustomerInput } from '../../types/customers'
import { NeedsPermission } from './NeedsPermission'

const SHOWN = 10

/** For a customer who asks the shop for a copy of their data, or to be forgotten. */
function PersonalData({ storeId, customerId, name }: { storeId: string; customerId: string; name: string }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function remove() {
    setBusy(true)
    setError(null)
    try {
      await customersApi.remove(storeId, customerId)
      toast.success('Their personal data is deleted')
      navigate('/admin/customers', { replace: true })
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }
  return (
    <Panel title="Personal data">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <ExportButton type="json" path={`/stores/${storeId}/customers/${customerId}/data`} name="customer-data" what="their data" />
        <button type="button" className={rowActionStyles('danger')} onClick={() => setAsking(true)}>Delete</button>
      </div>
      <Dialog open={asking} title={`Delete the data of ${name}?`} onClose={() => { setAsking(false); setError(null) }}>
        <p className="text-text-secondary">Their name, contacts, addresses and reviews go for good. Their orders stay in your sales, without a name.</p>
        {error && <div className="mt-4"><Alert>{error}</Alert></div>}
        <div className="mt-6 flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={() => setAsking(false)}>Cancel</Button>
          <Button type="button" variant="danger" loading={busy} onClick={() => void remove()}>Delete</Button>
        </div>
      </Dialog>
    </Panel>
  )
}

function CustomerView({ customer, orders, storeId, storeName, isOwner, onChanged }: { customer: Customer; orders: { rows: Order[]; total: number }; storeId: string; storeName: string; isOwner: boolean; onChanged: (c: Customer) => void }) {
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState(customer.note ?? '')
  const [saving, setSaving] = useState(false)
  const [more, setMore] = useState<Order[]>([])
  const [loadingMore, setLoadingMore] = useState(false)
  const [tagSuggestions, setTagSuggestions] = useState<string[]>([])
  const toast = useToast()
  const rows = [...orders.rows, ...more]
  const title = customer.name ?? customer.phone ?? customer.email ?? 'Customer'

  useEffect(() => {
    customersApi.tags(storeId).then((r) => setTagSuggestions(r.tags)).catch(() => undefined) // only suggestions
  }, [storeId])

  async function update(body: CustomerInput, done?: string) {
    try {
      onChanged(await customersApi.update(storeId, customer.id, body))
      if (done) toast.success(done)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <PageHeader title={title}>
        <Button variant="secondary" onClick={() => setEditing(true)}>Edit customer</Button>
        <Link to={`/admin/orders/drafts/new?customer=${customer.id}`} className={buttonStyles()}>Create order</Link>
      </PageHeader>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Orders" action={<span className="text-sm text-text-secondary">{customer.orders} {customer.orders === 1 ? 'order' : 'orders'}, {formatMoney(customer.spent, customer.currency)} spent</span>}>
            {rows.length === 0 ? (
              <p className="text-sm text-text-secondary">No orders yet.</p>
            ) : (
              <ul role="list" className="-mx-5 border-y border-border text-sm">
                {rows.map((o) => (
                  <li key={o.id} className="border-t border-border first:border-0">
                    <Link to={`/admin/orders/${o.id}`} className="flex min-h-14 items-center gap-3 px-5 -outline-offset-2 hover:bg-subtle">
                      <span className="w-14 shrink-0 font-semibold">#{o.orderNumber}</span>
                      <span className="min-w-0 flex-1 text-text-secondary">{formatDate(o.createdAt)}</span>
                      <MerchantStatusBadge order={o} />
                      <span className="min-w-20 text-right font-medium tabular-nums">{formatMoney(o.total, o.currency)}</span>
                      <ChevronRight aria-hidden="true" className="hidden h-4 w-4 shrink-0 text-text-muted sm:block" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {rows.length < orders.total && (
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                loading={loadingMore}
                onClick={() => {
                  setLoadingMore(true)
                  ordersApi
                    .list(storeId, { customerId: customer.id, limit: SHOWN, offset: rows.length })
                    .then((r) => setMore((m) => [...m, ...r.data]))
                    .catch((e) => toast.error(errorMessage(e)))
                    .finally(() => setLoadingMore(false))
                }}
              >
                Show more
              </Button>
            )}
          </Panel>

          <Panel title="Note for your team">
            <form className="flex flex-col items-start gap-3" onSubmit={(e) => { e.preventDefault(); setSaving(true); void update({ note: note.trim() || null }, 'Note saved.').finally(() => setSaving(false)) }}>
              <textarea aria-label="Note for your team" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={`w-full border-border-input py-2.5 ${FIELD}`} />
              <Button type="submit" variant="secondary" loading={saving} disabled={note.trim() === (customer.note ?? '')}>Save note</Button>
            </form>
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Contact">
            <div className="flex flex-col gap-1 break-words text-sm">
              {customer.phone && <a href={`tel:${customer.phone.replace(/[^\d+]/g, '')}`} className="underline underline-offset-2">{customer.phone}</a>}
              {customer.email && <a href={`mailto:${customer.email}`} className="underline underline-offset-2">{customer.email}</a>}
              {!customer.phone && !customer.email && <span className="text-text-secondary">No phone or email</span>}
              {customer.email && customer.offers !== 'none' && <span className="text-text-secondary">{customer.offers === 'agreed' ? 'Gets emails about offers' : 'Stopped emails about offers'}</span>}
              <span className="text-text-secondary">Customer since {formatDate(customer.createdAt)}</span>
            </div>
            <WhatsAppButton phone={customer.phone} country={customer.addresses[0]?.country} message={`Hello${customer.name ? ` ${customer.name}` : ''}, this is ${storeName}.`} className="mt-4 w-full" />
          </Panel>

          {customer.addresses.length > 0 && (
            <Panel title="Addresses">
              <ul role="list" className="flex flex-col gap-4 text-sm text-text-secondary">
                {customer.addresses.map((a, i) => (
                  <li key={i} className="flex flex-col break-words">
                    {a.name && a.name !== customer.name && <span>{a.name}</span>}
                    <span>{[a.line1, a.line2].filter(Boolean).join(', ')}</span>
                    <span>{[a.city, a.state, a.postalCode, a.country && countryName(a.country)].filter(Boolean).join(', ')}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <TagsPanel tags={customer.tags} suggestions={tagSuggestions} onSave={(tags) => update({ tags })} />
          {isOwner && <PersonalData storeId={storeId} customerId={customer.id} name={title} />}
        </div>
      </div>

      {editing && <CustomerDialog storeId={storeId} customer={customer} onClose={() => setEditing(false)} onSaved={(c) => { setEditing(false); onChanged(c); toast.success('Customer saved.') }} />}
    </div>
  )
}

function CustomerContent() {
  const { activeStore } = useAuth()
  const { customerId = '' } = useParams()
  const storeId = activeStore?.id
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [orders, setOrders] = useState<{ rows: Order[]; total: number } | null>(null)
  const [failure, setFailure] = useState<{ missing: boolean; message: string } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    setCustomer(null)
    setFailure(null)
    Promise.all([customersApi.get(storeId, customerId), ordersApi.list(storeId, { customerId, limit: SHOWN })])
      .then(([c, o]) => {
        if (!current) return
        setCustomer(c)
        setOrders({ rows: o.data, total: o.pagination.total })
      })
      .catch((e) => current && setFailure({ missing: e instanceof ApiError && e.status === 404, message: errorMessage(e, 'Could not load this customer.') }))
    return () => {
      current = false
    }
  }, [storeId, customerId, attempt])

  if (!activeStore || !storeId) return <p className="text-text-secondary">No shop found for this account yet.</p>
  if (failure?.missing) {
    return (
      <div className="flex flex-col gap-2">
        <PageHeader title="Customer not found" />
        <p className="text-text-secondary">This shop has no customer at this address.</p>
      </div>
    )
  }
  if (failure) return <LoadError message={failure.message} onRetry={() => setAttempt((n) => n + 1)} />
  if (!customer || !orders) return <div className="flex justify-center py-16"><Spinner label="Loading customer" /></div>
  return <CustomerView key={customer.id} customer={customer} orders={orders} storeId={storeId} storeName={activeStore.name} isOwner={activeStore.role === 'owner'} onChanged={setCustomer} />
}

export function CustomerPage() {
  return (
    <NeedsPermission permission="orders_write" title="Customer" what="Customers need the Orders permission">
      <CustomerContent />
    </NeedsPermission>
  )
}
