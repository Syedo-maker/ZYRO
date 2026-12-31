import { X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Panel } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FIELD, Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { deliveryDays } from '../../lib/delivery'
import { formatMoney } from '../../lib/format'
import { errorMessage, shippingZonesApi } from '../../lib/ordersApi'
import { PAKISTANI_CITIES } from '../../lib/places'
import type { ShippingZone, ShippingZoneInput } from '../../types/commerce'

const sameCity = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const numberOrNull = (s: string) => (s.trim() === '' ? null : Number(s))
const text = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n))

/** Cities typed one by one, or pasted as a list with commas. */
function CityList({ cities, typed, onTyped, onChange }: { cities: string[]; typed: string; onTyped: (s: string) => void; onChange: (cities: string[]) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="zone-city" className="text-sm font-medium">Cities</label>
      {cities.length > 0 && (
        <ul role="list" className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
          {cities.map((c) => (
            <li key={c} className="flex items-center rounded-md bg-subtle pl-2.5 text-sm">
              {c}
              <button type="button" aria-label={`Remove ${c}`} onClick={() => onChange(cities.filter((x) => x !== c))} className="grid h-8 w-8 place-items-center rounded-md text-text-secondary hover:text-text">
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          id="zone-city"
          list="zone-cities"
          autoComplete="off"
          value={typed}
          onChange={(e) => onTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !typed.trim()) return
            e.preventDefault()
            onChange(withTyped(cities, typed))
          }}
          className={`h-11 min-w-0 flex-1 border-border-input ${FIELD}`}
        />
        <datalist id="zone-cities">{PAKISTANI_CITIES.filter((c) => !cities.some((x) => sameCity(x, c))).map((c) => <option key={c} value={c} />)}</datalist>
        <Button type="button" variant="secondary" disabled={!typed.trim()} onClick={() => onChange(withTyped(cities, typed))}>Add city</Button>
      </div>
    </div>
  )
}
function withTyped(cities: string[], typed: string) {
  const next = [...cities]
  for (const c of typed.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)) if (!next.some((x) => sameCity(x, c))) next.push(c)
  return next
}

function ZoneForm({ initial, onSave, onCancel }: { initial?: ShippingZone; onSave: (v: ShippingZoneInput) => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    rate: text(initial?.rateAmount),
    freeAbove: text(initial?.freeAbove),
    minDays: text(initial?.minDays),
    maxDays: text(initial?.maxDays),
  })
  const [some, setSome] = useState((initial?.cities.length ?? 0) > 0)
  const [cities, setCities] = useState(initial?.cities ?? [])
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    // A city typed but not added yet counts too.
    const named = some ? withTyped(cities, typed) : []
    if (some && named.length === 0) return setError('Add at least one city, or choose every city.')
    setBusy(true)
    setError(null)
    try {
      await onSave({ name: form.name.trim(), cities: named, rateAmount: Number(form.rate), freeAbove: numberOrNull(form.freeAbove), minDays: numberOrNull(form.minDays), maxDays: numberOrNull(form.maxDays) })
    } catch (err) {
      setError(errorMessage(err, 'Could not save the delivery area.'))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
      <Input id="zone-name" label="Name shoppers see" value={form.name} onChange={set('name')} maxLength={100} required />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="zone-where" className="text-sm font-medium">Delivers to</label>
        <select id="zone-where" value={some ? 'some' : 'all'} onChange={(e) => setSome(e.target.value === 'some')} className={`h-11 border-border-input ${FIELD}`}>
          <option value="all">Every city no other area names</option>
          <option value="some">Only the cities I name</option>
        </select>
      </div>
      {some && <CityList cities={cities} typed={typed} onTyped={setTyped} onChange={(c) => { setCities(c); setTyped('') }} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input id="zone-rate" label="Price" type="number" inputMode="decimal" min="0" step="0.01" value={form.rate} onChange={set('rate')} required />
        <Input id="zone-free" label="Free for orders from (optional)" type="number" inputMode="decimal" min="0" step="0.01" value={form.freeAbove} onChange={set('freeAbove')} />
        <Input id="zone-min" label="Days, at least (optional)" type="number" inputMode="numeric" min="0" max="60" value={form.minDays} onChange={set('minDays')} />
        <Input id="zone-max" label="Days, at most (optional)" type="number" inputMode="numeric" min={form.minDays || 0} max="60" value={form.maxDays} onChange={set('maxDays')} />
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" loading={busy}>Save delivery area</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

/** Where the shop delivers, for how much and how fast. */
export function ShippingZonesPanel({ storeId, currency }: { storeId: string; currency: string }) {
  const [zones, setZones] = useState<ShippingZone[] | null>(null)
  const [editing, setEditing] = useState<ShippingZone | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setZones(await shippingZonesApi.list(storeId))
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [storeId])

  useEffect(() => {
    void reload()
  }, [reload])

  async function save(input: ShippingZoneInput) {
    if (editing && editing !== 'new') await shippingZonesApi.update(storeId, editing.id, input)
    else await shippingZonesApi.create(storeId, input)
    setEditing(null)
    await reload()
  }

  async function remove(zone: ShippingZone) {
    if (!confirm(`Delete the "${zone.name}" delivery area? Orders already placed are not affected.`)) return
    setError(null)
    try {
      await shippingZonesApi.remove(storeId, zone.id)
      await reload()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const money = (n: number) => formatMoney(n, currency)
  const where = (z: ShippingZone) => (z.cities.length === 0 ? (zones!.some((o) => o.cities.length > 0) ? 'Every other city' : 'Every city') : z.cities.length > 4 ? `${z.cities.slice(0, 3).join(', ')} and ${z.cities.length - 3} more` : z.cities.join(', '))

  return (
    <Panel title="Delivery areas" action={<Button onClick={() => setEditing('new')}>Add delivery area</Button>}>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <Dialog open={editing !== null} size="lg" title={editing === 'new' ? 'Add delivery area' : 'Edit delivery area'} onClose={() => setEditing(null)}>
        {editing && <ZoneForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? undefined : editing} onSave={save} onCancel={() => setEditing(null)} />}
      </Dialog>

      {zones === null && !error && <Spinner label="Loading delivery areas" />}
      {zones?.length === 0 && <p className="py-4 text-sm text-text-secondary">Delivery is free to every city until you add an area.</p>}
      {zones && zones.length > 0 && zones.every((z) => z.cities.length > 0) && <p className="mb-3 text-sm text-text-secondary">Shoppers in other cities cannot order.</p>}
      {zones && zones.length > 0 && (
        <ul role="list" className="flex flex-col divide-y divide-border text-sm">
          {zones.map((z) => (
            <li key={z.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <div className="min-w-0 flex-1 basis-56 break-words">
                <p className="font-semibold">{z.name}</p>
                <p className="text-text-secondary">{[where(z), deliveryDays(z)].filter(Boolean).join('. ')}</p>
              </div>
              <div className="basis-36 sm:text-right">
                <p className="font-semibold tabular-nums">{z.rateAmount === 0 ? 'Free' : money(z.rateAmount)}</p>
                {z.freeAbove !== null && z.rateAmount > 0 && <p className="text-text-secondary">Free from {money(z.freeAbove)}</p>}
              </div>
              <div className="flex gap-4">
                <button type="button" onClick={() => setEditing(z)} aria-label={`Edit ${z.name}`} className={rowActionStyles()}>Edit</button>
                <button type="button" onClick={() => void remove(z)} aria-label={`Delete ${z.name}`} className={rowActionStyles('danger')}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
