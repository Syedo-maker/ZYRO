import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Panel } from '../../components/page/PageHeader'
import { SaveBar } from '../../components/page/SaveBar'
import { Alert } from '../../components/ui/Alert'
import { FIELD, Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { useAuth } from '../../context/AuthContext'
import { advisorApi } from '../../lib/advisorApi'
import { errorMessage } from '../../lib/ordersApi'
import { storeSettingsApi, type CurrencySetting } from '../../lib/storeSettingsApi'
import { AddressPanel } from './AddressPanel'
import { OwnerOnly } from './OwnerOnly'
import { ShopDataPanel } from './ShopDataPanel'
import { ShopStatusPanel } from './ShopStatusPanel'

interface Form {
  listed: boolean
  about: string
  email: string
  phone: string
  currency: string
  taxRate: string
  taxIncluded: boolean
  shareTrends: boolean
  tips: boolean
}

/** What is saved together. Only the parts that changed are sent. */
const PARTS: { keys: (keyof Form)[]; save: (storeId: string, f: Form) => Promise<unknown> }[] = [
  { keys: ['listed', 'about'], save: (id, f) => storeSettingsApi.setDirectoryListing(id, { listedInDirectory: f.listed, description: f.about.trim() || null }) },
  { keys: ['email', 'phone'], save: (id, f) => storeSettingsApi.setContact(id, { contactEmail: f.email.trim() || null, contactPhone: f.phone.trim() || null }) },
  { keys: ['currency'], save: (id, f) => storeSettingsApi.setCurrency(id, f.currency) },
  { keys: ['taxRate', 'taxIncluded'], save: (id, f) => storeSettingsApi.setTax(id, { taxRate: Number(f.taxRate) || 0, pricesIncludeTax: f.taxIncluded }) },
  { keys: ['shareTrends'], save: (id, f) => storeSettingsApi.setTrendSharing(id, f.shareTrends) },
  { keys: ['tips'], save: (id, f) => advisorApi.setEnabled(id, f.tips) },
]

async function read(storeId: string) {
  const [listing, contact, currency, tax, trends, advisor] = await Promise.all([
    storeSettingsApi.directoryListing(storeId),
    storeSettingsApi.contact(storeId),
    storeSettingsApi.currency(storeId),
    storeSettingsApi.tax(storeId),
    storeSettingsApi.trendSharing(storeId),
    advisorApi.get(storeId),
  ])
  const form: Form = {
    listed: listing.listedInDirectory,
    about: listing.description ?? '',
    email: contact.contactEmail ?? '',
    phone: contact.contactPhone ?? '',
    currency: currency.currency,
    taxRate: String(tax.taxRate),
    taxIncluded: tax.pricesIncludeTax,
    shareTrends: trends.shareSalesInTrends,
    tips: advisor.enabled,
  }
  // Why the shop is not on the list although its owner wants it there (no products yet, say).
  return { form, currency, notListed: listing.listedInDirectory && !listing.listed ? listing.reason : null }
}

const SELECT = `h-11 border-border-input ${FIELD}`

function SettingsForm({ storeId }: { storeId: string }) {
  const { user } = useAuth()
  const toast = useToast()
  const [saved, setSaved] = useState<{ form: Form; currency: CurrencySetting; notListed: string | null } | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const now = await read(storeId)
    setSaved(now)
    setForm(now.form)
  }, [storeId])
  useEffect(() => {
    load().catch((e) => setError(errorMessage(e, 'Could not load your settings.')))
  }, [load])

  if (!saved || !form) return error ? <Alert>{error}</Alert> : <Spinner label="Loading your settings" />

  const set = (change: Partial<Form>) => setForm({ ...form, ...change })
  const isChanged = (part: (typeof PARTS)[number]) => part.keys.some((k) => form[k] !== saved.form[k])
  const { currency } = saved

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    setBusy(true)
    setError(null)
    try {
      for (const part of PARTS.filter(isChanged)) {
        await part.save(storeId, form)
        // Saved for good, even when a later part is refused.
        setSaved((s) => s && { ...s, form: { ...s.form, ...Object.fromEntries(part.keys.map((k) => [k, form[k]])) } })
      }
      await load()
      toast.success('Settings saved')
    } catch (err) {
      setError(errorMessage(err, 'Could not save your settings.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5">
      <Panel title="Shop list">
        <div className="flex flex-col gap-4">
          <label className="flex min-h-11 items-center gap-2.5 text-sm font-medium">
            <input type="checkbox" checked={form.listed} onChange={(e) => set({ listed: e.target.checked })} className="h-4 w-4" />
            Show my shop on ZYRO's shop list
          </label>
          {form.listed && saved.notListed && <Alert tone="info">{saved.notListed}</Alert>}
          {form.listed && <Input id="store-description" label="One line about your shop" maxLength={200} value={form.about} onChange={(e) => set({ about: e.target.value })} placeholder="Hand-made pottery from Multan" />}
        </div>
      </Panel>

      <Panel title="Contact">
        <p className="mb-4 text-sm text-text-secondary">Customers see this in their order emails. New orders are emailed to you here.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input id="contact-email" label="Email" type="email" maxLength={254} value={form.email} onChange={(e) => set({ email: e.target.value })} placeholder={user?.email} />
          <Input id="contact-phone" label="Phone or WhatsApp" type="tel" maxLength={40} value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
        </div>
      </Panel>

      <Panel title="Currency and tax">
        <div className="grid gap-4 sm:grid-cols-2">
          {currency.locked ? (
            <div className="flex flex-col gap-1.5 text-sm sm:col-span-2">
              <p className="font-medium">{currency.options.find((o) => o.code === currency.currency)?.name ?? 'Currency'} ({currency.currency})</p>
              <p className="text-text-secondary">{currency.reason}</p>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="store-currency" className="text-sm font-medium">Currency</label>
              <select id="store-currency" value={form.currency} onChange={(e) => set({ currency: e.target.value })} className={SELECT}>
                {currency.options.map((o) => <option key={o.code} value={o.code}>{o.name} ({o.code})</option>)}
              </select>
              <p className="text-sm text-text-secondary">
                {form.currency === saved.form.currency ? 'You can change this until your first sale.' : 'Your prices keep their numbers, so check them after saving.'}
              </p>
            </div>
          )}
          <Input id="tax-rate" label="Tax rate (%)" type="number" inputMode="decimal" min={0} max={100} step="0.01" required value={form.taxRate} onChange={(e) => set({ taxRate: e.target.value })} />
          {Number(form.taxRate) > 0 && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tax-included" className="text-sm font-medium">Your prices</label>
              <select id="tax-included" value={form.taxIncluded ? 'included' : 'added'} onChange={(e) => set({ taxIncluded: e.target.value === 'included' })} className={SELECT}>
                <option value="included">Already include tax</option>
                <option value="added">Tax is added at checkout</option>
              </select>
            </div>
          )}
        </div>
      </Panel>

      <Panel title="Tips and trends">
        <label className="flex min-h-11 items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" checked={form.tips} onChange={(e) => set({ tips: e.target.checked })} className="h-4 w-4" />
          Show a tip on Home every week
        </label>
        <label className="flex min-h-11 items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" checked={form.shareTrends} onChange={(e) => set({ shareTrends: e.target.checked })} className="h-4 w-4" />
          Include my shop's sales in shared platform trends
        </label>
        <p className="text-sm text-text-secondary">Only totals across many shops. Your shop, customers and orders are never named.</p>
      </Panel>

      <SaveBar changed={PARTS.some(isChanged)} busy={busy} error={error} onDiscard={() => { setForm(saved.form); setError(null) }} />
    </form>
  )
}

/** The shop itself: open or closed, on the shop list, how to reach it, its currency and tax. */
export function SettingsPage() {
  return (
    <OwnerOnly title="Settings">
      {(shop) => (
        <>
          <ShopStatusPanel storeId={shop.id} />
          <AddressPanel shop={shop} />
          <SettingsForm key={shop.id} storeId={shop.id} />
          <ShopDataPanel shop={shop} />
        </>
      )}
    </OwnerOnly>
  )
}
