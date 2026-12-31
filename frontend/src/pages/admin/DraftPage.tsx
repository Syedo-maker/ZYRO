import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { PageHeader, Panel } from '../../components/page/PageHeader'
import { Picker } from '../../components/page/Picker'
import { TagsPanel } from '../../components/page/TagsPanel'
import { Alert } from '../../components/ui/Alert'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FIELD, Input } from '../../components/ui/Input'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { customersApi, draftsApi } from '../../lib/customersApi'
import { formatMoney } from '../../lib/format'
import { errorMessage, ordersApi } from '../../lib/ordersApi'
import { productsApi } from '../../lib/productsApi'
import { storefrontApi } from '../../lib/storefrontApi'
import type { Product } from '../../types/api'
import type { Customer, DraftInput, DraftOrder, DraftPayment } from '../../types/customers'
import { NeedsPermission } from './NeedsPermission'

interface Line {
  productId: string
  /** The product's own id when it has no options. */
  variantId: string
  title: string | null
  unitPrice: number
  stock: number
  quantity: string
}

/** A product as what can be put in an order: each of its options, or itself. */
const choices = (p: Product) =>
  p.variants.length
    ? p.variants.map((v) => ({ id: v.id, productId: p.id, title: `${p.title} (${v.title})`, unitPrice: v.salePrice, stock: v.stock }))
    : [{ id: p.id, productId: p.id, title: p.title, unitPrice: p.salePrice, stock: p.stock }]

const EMPTY_ADDRESS = { line1: '', line2: '', city: '', state: '', postalCode: '', country: 'PK' }
const PAYMENTS: { value: DraftPayment; label: string }[] = [
  { value: 'cod', label: 'Cash on delivery' },
  { value: 'bank_transfer', label: 'Bank transfer, not received yet' },
  { value: 'paid_cash', label: 'Already paid in cash' },
  { value: 'paid_other', label: 'Already paid another way' },
]

interface Form {
  customerId: string | null
  name: string
  email: string
  phone: string
  address: typeof EMPTY_ADDRESS
  lines: Line[]
  shipping: string
  discount: string
  discountReason: string
  note: string
  tags: string[]
}

const BLANK: Form = { customerId: null, name: '', email: '', phone: '', address: EMPTY_ADDRESS, lines: [], shipping: '', discount: '', discountReason: '', note: '', tags: [] }

function fromDraft(d: DraftOrder): Form {
  const a = d.address
  return {
    customerId: d.customerId ?? null,
    name: d.name ?? '',
    email: d.email ?? '',
    phone: d.phone ?? '',
    address: { line1: a?.line1 ?? '', line2: a?.line2 ?? '', city: a?.city ?? '', state: a?.state ?? '', postalCode: a?.postalCode ?? '', country: a?.country ?? 'PK' },
    lines: d.items.map((i) => ({ productId: i.productId, variantId: i.variantId, title: i.title, unitPrice: i.unitPrice, stock: i.stock, quantity: String(i.quantity) })),
    shipping: d.shippingAmount ? String(d.shippingAmount) : '',
    discount: d.discountAmount ? String(d.discountAmount) : '',
    discountReason: d.discountReason ?? '',
    note: d.note ?? '',
    tags: d.tags,
  }
}

const toInput = (f: Form): DraftInput => ({
  customerId: f.customerId,
  name: f.name.trim(),
  email: f.email.trim(),
  phone: f.phone.trim(),
  address: f.address.line1.trim() || f.address.city.trim() ? { ...f.address, country: f.address.country.trim() || 'PK' } : null,
  items: f.lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: Math.max(1, Math.floor(Number(l.quantity) || 1)) })),
  shippingAmount: Number(f.shipping) || 0,
  discountAmount: Number(f.discount) || 0,
  discountReason: f.discountReason.trim(),
  note: f.note.trim(),
  tags: f.tags,
})

function DraftForm({ storeId, currency, draft, customer }: { storeId: string; currency: string; draft: DraftOrder | null; customer: Customer | null }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [draftId, setDraftId] = useState(draft?.id ?? null)
  const [form, setForm] = useState<Form>(() => (draft ? fromDraft(draft) : customer ? withCustomer(BLANK, customer) : BLANK))
  const [busy, setBusy] = useState<'save' | 'place' | 'remove' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The saved draft with its real total, while the merchant says how it is paid.
  const [placing, setPlacing] = useState<DraftOrder | null>(null)
  const [payment, setPayment] = useState<DraftPayment>('cod')
  const [removing, setRemoving] = useState(false)
  const [tagSuggestions, setTagSuggestions] = useState<string[]>([])

  useEffect(() => {
    ordersApi.tags(storeId).then((r) => setTagSuggestions(r.tags)).catch(() => undefined) // only suggestions
  }, [storeId])

  const money = (n: number) => formatMoney(n, currency)
  const set = (changes: Partial<Form>) => setForm((f) => ({ ...f, ...changes }))
  const setLine = (variantId: string, quantity: string) => set({ lines: form.lines.map((l) => (l.variantId === variantId ? { ...l, quantity } : l)) })
  const subtotal = form.lines.reduce((s, l) => s + l.unitPrice * (Number(l.quantity) || 0), 0)
  const missing = form.lines.filter((l) => l.title === null)

  async function save(): Promise<DraftOrder> {
    const saved = draftId ? await draftsApi.update(storeId, draftId, toInput(form)) : await draftsApi.create(storeId, toInput(form))
    setDraftId(saved.id)
    return saved
  }
  async function run(kind: 'save' | 'place' | 'remove', action: () => Promise<void>) {
    setBusy(kind)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <PageHeader title={draft ? 'Draft order' : 'Create order'}>
        {draftId && <Button variant="ghost" disabled={busy !== null} onClick={() => setRemoving(true)}>Delete draft</Button>}
        <Button variant="secondary" loading={busy === 'save'} disabled={busy !== null} onClick={() => void run('save', async () => { await save(); toast.success('Draft saved.'); navigate('/admin/orders/drafts') })}>Save as draft</Button>
        <Button disabled={busy !== null || form.lines.length === 0 || missing.length > 0} loading={busy === 'place' && !placing} onClick={() => void run('place', async () => setPlacing(await save()))}>Create order</Button>
      </PageHeader>
      {error && !placing && <Alert>{error}</Alert>}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Items">
            <Picker
              label="Add a product"
              placeholder="Search by name"
              nothing="No product matches."
              search={(q) => productsApi.list(storeId, { q, limit: 8 }).then((r) => r.data.flatMap(choices))}
              row={(p) => (
                <>
                  <span className="min-w-0 flex-1 truncate">{p.title}</span>
                  <span className={`shrink-0 ${p.stock > 0 ? 'text-text-secondary' : 'text-danger'}`}>{p.stock > 0 ? `${p.stock} in stock` : 'Sold out'}</span>
                  <span className="shrink-0 tabular-nums">{money(p.unitPrice)}</span>
                </>
              )}
              onPick={(p) => {
                const line = form.lines.find((l) => l.variantId === p.id)
                if (line) setLine(p.id, String((Number(line.quantity) || 0) + 1))
                else set({ lines: [...form.lines, { productId: p.productId, variantId: p.id, title: p.title, unitPrice: p.unitPrice, stock: p.stock, quantity: '1' }] })
              }}
            />
            {form.lines.length > 0 && (
              <ul role="list" className="mt-5 flex flex-col divide-y divide-border text-sm">
                {form.lines.map((l) => (
                  <li key={l.variantId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    <span className="min-w-0 flex-1 basis-40 break-words">
                      {l.title ?? 'Deleted product'}
                      {l.title !== null && (Number(l.quantity) || 0) > l.stock && <span className="block text-danger">Only {l.stock} in stock</span>}
                    </span>
                    <input type="number" inputMode="numeric" min={1} aria-label={`Quantity of ${l.title ?? 'deleted product'}`} value={l.quantity} onChange={(e) => setLine(l.variantId, e.target.value)} className={`h-11 w-20 border-border-input text-right tabular-nums ${FIELD}`} />
                    <span className="min-w-20 text-right tabular-nums">{money(l.unitPrice * (Number(l.quantity) || 0))}</span>
                    <button type="button" className={rowActionStyles('danger')} aria-label={`Remove ${l.title ?? 'deleted product'}`} onClick={() => set({ lines: form.lines.filter((x) => x !== l) })}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-3">
              <Input id="draft-shipping" label="Delivery charge" type="number" inputMode="decimal" min={0} step="0.01" value={form.shipping} onChange={(e) => set({ shipping: e.target.value })} />
              <Input id="draft-discount" label="Discount" type="number" inputMode="decimal" min={0} step="0.01" value={form.discount} onChange={(e) => set({ discount: e.target.value })} />
              {Number(form.discount) > 0 && <Input id="draft-discount-reason" label="Reason (optional)" value={form.discountReason} maxLength={200} onChange={(e) => set({ discountReason: e.target.value })} />}
            </div>
            <p className="mt-5 flex justify-between border-t border-border pt-4 font-semibold">
              <span>Total before tax</span>
              <span className="tabular-nums">{money(Math.max(0, subtotal - (Number(form.discount) || 0)) + (Number(form.shipping) || 0))}</span>
            </p>
          </Panel>

          <Panel title="Note for your team">
            <textarea aria-label="Note for your team" rows={2} maxLength={2000} value={form.note} onChange={(e) => set({ note: e.target.value })} className={`w-full border-border-input py-2.5 ${FIELD}`} />
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Customer">
            <div className="flex flex-col gap-4">
              {form.customerId ? (
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 break-words text-text-secondary">Saved customer</span>
                  <button type="button" className={rowActionStyles()} onClick={() => set({ customerId: null, name: '', email: '', phone: '', address: EMPTY_ADDRESS })}>Change customer</button>
                </p>
              ) : (
                <Picker
                  label="Find a customer"
                  placeholder="Name, phone or email"
                  nothing="No customer matches. Enter their details below."
                  search={(q) => customersApi.list(storeId, { q, limit: 8 }).then((r) => r.data)}
                  row={(c) => (
                    <span className="min-w-0">
                      <span className="block truncate">{c.name ?? c.phone ?? c.email}</span>
                      {c.name && <span className="block truncate text-text-secondary">{c.phone ?? c.email}</span>}
                    </span>
                  )}
                  onPick={(c) => void customersApi.get(storeId, c.id).then((full) => setForm((f) => withCustomer(f, full))).catch((e) => setError(errorMessage(e)))}
                />
              )}
              <Input id="draft-name" label="Name" maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} />
              <Input id="draft-phone" label="Phone" type="tel" maxLength={40} value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
              <Input id="draft-email" label="Email (optional)" type="email" maxLength={254} value={form.email} onChange={(e) => set({ email: e.target.value })} />
              <Input id="draft-line1" label="Address" maxLength={200} value={form.address.line1} onChange={(e) => set({ address: { ...form.address, line1: e.target.value } })} />
              <Input id="draft-line2" label="Area or landmark (optional)" maxLength={200} value={form.address.line2} onChange={(e) => set({ address: { ...form.address, line2: e.target.value } })} />
              <div className="grid grid-cols-2 gap-4">
                <Input id="draft-city" label="City" maxLength={100} value={form.address.city} onChange={(e) => set({ address: { ...form.address, city: e.target.value } })} />
                <Input id="draft-postal" label="Postal code" maxLength={32} value={form.address.postalCode} onChange={(e) => set({ address: { ...form.address, postalCode: e.target.value } })} />
              </div>
            </div>
          </Panel>
          <TagsPanel tags={form.tags} suggestions={tagSuggestions} onSave={async (tags) => set({ tags })} />
        </div>
      </div>

      {placing && (
        <Dialog open onClose={() => { setPlacing(null); setError(null) }} title="Create this order?">
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault()
              void run('place', async () => {
                const { orderId, orderNumber } = await draftsApi.place(storeId, placing.id, payment)
                toast.success(`Order #${orderNumber} created.`)
                navigate(`/admin/orders/${orderId}`, { replace: true })
              })
            }}
          >
            <dl className="flex flex-col gap-2 text-sm">
              {([['Subtotal', placing.subtotal], ['Discount', -placing.discountAmount], ['Delivery', placing.shippingAmount], [placing.taxIncluded ? 'Tax included' : 'Tax', placing.taxAmount]] as const).filter(([, v]) => v !== 0).map(([label, v]) => (
                <div key={label} className="flex justify-between gap-4"><dt className="text-text-secondary">{label}</dt><dd className="tabular-nums">{v < 0 ? `−${money(-v)}` : money(v)}</dd></div>
              ))}
              <div className="flex justify-between gap-4 border-t border-border pt-3 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(placing.total)}</dd></div>
            </dl>
            <fieldset className="flex flex-col gap-1 text-sm">
              <legend className="mb-1 font-medium">Payment</legend>
              {PAYMENTS.map((p) => (
                <label key={p.value} className="flex min-h-10 items-center gap-2.5">
                  <input type="radio" name="payment" value={p.value} checked={payment === p.value} onChange={() => setPayment(p.value)} className="h-4 w-4 accent-brand-ink" />
                  {p.label}
                </label>
              ))}
            </fieldset>
            {error && <Alert>{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" disabled={busy !== null} onClick={() => { setPlacing(null); setError(null) }}>Close</Button>
              <Button type="submit" loading={busy === 'place'}>Create order</Button>
            </div>
          </form>
        </Dialog>
      )}

      <Dialog open={removing} onClose={() => setRemoving(false)} title="Delete this draft?">
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setRemoving(false)}>Keep draft</Button>
          <Button variant="danger" loading={busy === 'remove'} onClick={() => void run('remove', async () => { await draftsApi.remove(storeId, draftId!); toast.success('Draft deleted.'); navigate('/admin/orders/drafts', { replace: true }) }).then(() => setRemoving(false))}>Delete draft</Button>
        </div>
      </Dialog>
    </div>
  )
}

/** Fills the customer's details, and the last place they had an order sent. */
function withCustomer(f: Form, c: Customer): Form {
  const a = c.addresses[0]
  return {
    ...f,
    customerId: c.id,
    name: c.name ?? '',
    email: c.email ?? '',
    phone: c.phone ?? '',
    address: a ? { line1: a.line1 ?? '', line2: a.line2 ?? '', city: a.city ?? '', state: a.state ?? '', postalCode: a.postalCode ?? '', country: a.country ?? 'PK' } : EMPTY_ADDRESS,
  }
}

function DraftContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const { draftId } = useParams()
  const [params] = useSearchParams()
  const customerId = params.get('customer')
  const navigate = useNavigate()
  const [ready, setReady] = useState<{ currency: string; draft: DraftOrder | null; customer: Customer | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    setReady(null)
    setError(null)
    Promise.all([storefrontApi.getStore(storeId), draftId ? draftsApi.get(storeId, draftId) : null, !draftId && customerId ? customersApi.get(storeId, customerId) : null])
      .then(([store, draft, customer]) => {
        if (!current) return
        // Opened from an old tab after it became an order: show the order.
        if (draft?.orderId) navigate(`/admin/orders/${draft.orderId}`, { replace: true })
        else setReady({ currency: store.currency, draft, customer })
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not open this page.')))
    return () => {
      current = false
    }
  }, [storeId, draftId, customerId, attempt, navigate])

  if (!storeId) return <p className="text-text-secondary">No store found for this account yet.</p>
  if (error) return <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} />
  if (!ready) return <div className="flex justify-center py-16"><Spinner label="Loading" /></div>
  return <DraftForm key={draftId ?? 'new'} storeId={storeId} {...ready} />
}

/** An order the shop writes for a customer who called, messaged or walked in. */
export function DraftPage() {
  return (
    <NeedsPermission permission="orders_write" title="Create order" what="Creating orders needs the Orders permission">
      <DraftContent />
    </NeedsPermission>
  )
}
