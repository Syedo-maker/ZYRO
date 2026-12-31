import { useState, type FormEvent, type ReactNode } from 'react'
import { Picker } from '../../components/page/Picker'
import { Alert } from '../../components/ui/Alert'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Input } from '../../components/ui/Input'
import { endOfDay, startOfDay, toDateInput } from '../../lib/discounts'
import { errorMessage } from '../../lib/ordersApi'
import { productsApi } from '../../lib/productsApi'
import { discountsApi } from '../../lib/shopApi'
import type { DiscountCode, DiscountType } from '../../types/shop'

function Segments<T extends string>({ name, legend, options, value, onChange }: { name: string; legend: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <fieldset className="grid grid-cols-2 gap-2">
      <legend className="sr-only">{legend}</legend>
      {options.map(([v, label]) => (
        <label key={v} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-control border px-3 py-2 text-center text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${value === v ? 'border-text bg-text text-bg' : 'border-border'}`}>
          <input type="radio" name={name} className="sr-only" checked={value === v} onChange={() => onChange(v)} />
          {label}
        </label>
      ))}
    </fieldset>
  )
}

function Actions({ busy, label, doing, onClose }: { busy: boolean; label: string; doing: string; onClose: () => void }) {
  return (
    <div className="flex gap-3">
      <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
      <Button type="submit" className="flex-1" disabled={busy}>{busy ? doing : label}</Button>
    </div>
  )
}

/** Runs a form's save, keeping what went wrong. */
function useSave(done: () => void) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return {
    error,
    busy,
    submit: (save: () => Promise<unknown>) => async (e: FormEvent) => {
      e.preventDefault()
      setError(null)
      setBusy(true)
      try {
        await save()
        done()
      } catch (err) {
        setError(errorMessage(err))
        setBusy(false)
      }
    },
  }
}

/** The one field list both dialogs share: who may use it, how often and when. */
function Limits({ id, min, setMin, limit, setLimit, starts, setStarts, expires, setExpires, used = 0, children }: {
  id: string
  min: string
  setMin: (v: string) => void
  /** Absent for an automatic discount, which has no uses to run out of. */
  limit?: string
  setLimit?: (v: string) => void
  starts: string
  setStarts: (v: string) => void
  expires: string
  setExpires: (v: string) => void
  used?: number
  children?: ReactNode
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className={setLimit ? '' : 'sm:col-span-2'}>
        <Input id={`${id}-min`} label="Minimum spend" type="number" min="0" step="0.01" className="w-full" value={min} onChange={(e) => setMin(e.target.value)} />
      </div>
      {setLimit && <Input id={`${id}-limit`} label={used ? `Usage limit (used ${used} times)` : 'Usage limit'} type="number" min={Math.max(1, used)} step="1" value={limit} onChange={(e) => setLimit(e.target.value)} />}
      <Input id={`${id}-starts`} label="First day" type="date" value={starts} onChange={(e) => setStarts(e.target.value)} />
      <Input id={`${id}-expires`} label="Last day" type="date" min={starts || undefined} value={expires} onChange={(e) => setExpires(e.target.value)} />
      {children}
    </div>
  )
}

const num = (v: string) => (v ? Number(v) : undefined)

export function CreateDiscountDialog({ storeId, currency, onClose, onCreated }: { storeId: string; currency: string; onClose: () => void; onCreated: () => void }) {
  const [how, setHow] = useState<'code' | 'automatic'>('code')
  const [code, setCode] = useState('')
  const [type, setType] = useState<DiscountType>('percentage')
  const [value, setValue] = useState('')
  const [buy, setBuy] = useState('2')
  const [get, setGet] = useState('1')
  const [products, setProducts] = useState<{ id: string; title: string }[]>([])
  const [min, setMin] = useState('')
  const [limit, setLimit] = useState('')
  const [once, setOnce] = useState(false)
  const [starts, setStarts] = useState('')
  const [expires, setExpires] = useState('')
  const automatic = how === 'automatic'
  const priced = type === 'percentage' || type === 'fixed'

  const { error, busy, submit } = useSave(onCreated)
  const save = submit(() =>
    discountsApi.create(storeId, {
      code: code.trim(),
      automatic,
      type,
      ...(priced ? { value: Number(value) } : {}),
      ...(type === 'buy_x_get_y' ? { buyQuantity: Number(buy), getQuantity: Number(get), productIds: products.map((p) => p.id) } : {}),
      minSubtotal: num(min),
      startsAt: starts ? startOfDay(starts) : undefined,
      expiresAt: expires ? endOfDay(expires) : undefined,
      ...(automatic ? {} : { usageLimit: num(limit), oncePerCustomer: once }),
    }),
  )

  return (
    <Dialog open title="New discount" onClose={onClose} size="lg">
      <form onSubmit={save} className="flex flex-col gap-5">
        <Segments name="dc-how" legend="How it is used" options={[['code', 'Shoppers type a code'], ['automatic', 'Applies by itself']]} value={how} onChange={setHow} />
        {automatic ? (
          <Input id="dc-name" label="Name shoppers see" placeholder="Eid sale" required minLength={3} maxLength={30} value={code} onChange={(e) => setCode(e.target.value)} />
        ) : (
          <Input id="dc-code" label="Code" placeholder="EID20" required pattern="[A-Za-z0-9_\-]{3,30}" title="3 to 30 letters, digits, - or _" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        )}
        <Segments
          name="dc-type"
          legend="Discount"
          options={[['percentage', 'Percent off'], ['fixed', 'Amount off'], ['free_shipping', 'Free delivery'], ['buy_x_get_y', 'Buy some, get some free']]}
          value={type}
          onChange={setType}
        />
        {priced && (
          <Input id="dc-value" label={type === 'percentage' ? 'Percent' : `Amount (${currency})`} type="number" required min="0.01" max={type === 'percentage' ? 100 : undefined} step="0.01" value={value} onChange={(e) => setValue(e.target.value)} />
        )}
        {type === 'buy_x_get_y' && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <Input id="dc-buy" label="Buy" type="number" required min="1" max="100" step="1" value={buy} onChange={(e) => setBuy(e.target.value)} />
              <Input id="dc-get" label="Get free" type="number" required min="1" max="100" step="1" value={get} onChange={(e) => setGet(e.target.value)} />
            </div>
            <Picker
              label="Only on these products (optional)"
              placeholder="Search by name"
              nothing="No product matches."
              search={(q) => productsApi.list(storeId, { q, limit: 8 }).then((r) => r.data)}
              row={(p) => <span className="min-w-0 flex-1 truncate">{p.title}</span>}
              onPick={(p) => setProducts((all) => (all.some((x) => x.id === p.id) ? all : [...all, { id: p.id, title: p.title }]))}
            />
            {products.length > 0 && (
              <ul className="flex flex-col text-sm">
                {products.map((p) => (
                  <li key={p.id} className="flex min-h-11 items-center justify-between gap-4 border-b border-border last:border-0">
                    <span className="min-w-0 truncate">{p.title}</span>
                    <button type="button" className={rowActionStyles()} aria-label={`Remove ${p.title}`} onClick={() => setProducts(products.filter((x) => x.id !== p.id))}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm text-text-secondary">The cheapest items are the free ones.</p>
          </>
        )}
        <details className="group">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center text-sm font-semibold underline underline-offset-4">Limits and dates</summary>
          <div className="pt-3">
            <Limits id="dc" {...{ min, setMin, starts, setStarts, expires, setExpires }} {...(automatic ? {} : { limit, setLimit })}>
              {!automatic && (
                <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm sm:col-span-2">
                  <input type="checkbox" checked={once} onChange={(e) => setOnce(e.target.checked)} className="h-4 w-4 accent-brand-ink" />
                  Once per customer
                </label>
              )}
            </Limits>
          </div>
        </details>
        {error && <Alert>{error}</Alert>}
        <Actions busy={busy} label="Create discount" doing="Creating..." onClose={onClose} />
      </form>
    </Dialog>
  )
}

/** The offer itself stays as it was made, so past orders can be explained. */
export function EditDiscountDialog({ storeId, discount, onClose, onSaved }: { storeId: string; discount: DiscountCode; onClose: () => void; onSaved: () => void }) {
  const [limit, setLimit] = useState(discount.usageLimit?.toString() ?? '')
  const [min, setMin] = useState(discount.minSubtotal?.toString() ?? '')
  const [starts, setStarts] = useState(toDateInput(discount.startsAt))
  const [expires, setExpires] = useState(toDateInput(discount.expiresAt))
  const { error, busy, submit } = useSave(onSaved)
  const save = submit(() =>
    discountsApi.update(storeId, discount.id, {
      ...(discount.automatic ? {} : { usageLimit: num(limit) ?? null }),
      minSubtotal: num(min) ?? null,
      startsAt: starts ? startOfDay(starts) : null,
      expiresAt: expires ? endOfDay(expires) : null,
    }),
  )
  return (
    <Dialog open title={`Edit ${discount.code}`} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-5">
        <Limits id="ed" used={discount.usageCount} {...{ min, setMin, starts, setStarts, expires, setExpires }} {...(discount.automatic ? {} : { limit, setLimit })} />
        <p className="text-sm text-text-secondary">For a different offer, make a new discount.</p>
        {error && <Alert>{error}</Alert>}
        <Actions busy={busy} label="Save" doing="Saving..." onClose={onClose} />
      </form>
    </Dialog>
  )
}
