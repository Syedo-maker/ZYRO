import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../context/AuthContext'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { PageHeader } from '../../components/page/PageHeader'
import { Spinner } from '../../components/ui/Spinner'
import { errorMessage } from '../../lib/ordersApi'
import { storeSettingsApi, type CurrencySetting } from '../../lib/storeSettingsApi'
import { PaymentMethodsPanel } from './PaymentMethodsPanel'
import { ContactPanel } from './ContactPanel'
import { DirectoryPanel } from './DirectoryPanel'
import { TrendSharingPanel } from './TrendSharingPanel'
import { ShopStatusPanel } from './ShopStatusPanel'
import { TaxPanel } from './TaxPanel'
import { PoliciesPanel } from './PoliciesPanel'

/**
 * The owner's store settings. For now: the currency the store sells in. It can be changed until the
 * store's first sale; after that the page says why it is fixed, because past orders and reports are
 * in that currency and prices are stored as plain numbers.
 */
export function SettingsPage() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const isOwner = activeStore?.role === 'owner'
  const [setting, setSetting] = useState<CurrencySetting | null>(null)
  const [choice, setChoice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    if (!storeId) return
    const s = await storeSettingsApi.currency(storeId)
    setSetting(s)
    setChoice(s.currency)
  }, [storeId])

  useEffect(() => {
    if (!isOwner) return
    load().catch((e) => setError(errorMessage(e, 'Could not load your settings.')))
  }, [load, isOwner])

  // The panels are drawn once the settings have loaded, too late for the browser's own jump to #ways-to-pay.
  const loaded = setting !== null
  useEffect(() => {
    if (loaded && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
  }, [loaded])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!storeId) return
    setSaving(true)
    setError(null)
    setSaved(null)
    try {
      await storeSettingsApi.setCurrency(storeId, choice)
      await load()
      setSaved(`Prices in your store are now shown in ${setting?.options.find((o) => o.code === choice)?.name ?? choice}.`)
    } catch (err) {
      setError(errorMessage(err, 'Could not change the currency.'))
      await load().catch(() => undefined)
    } finally {
      setSaving(false)
    }
  }

  if (!activeStore) return <p className="text-sm text-text-secondary">Create a store first.</p>
  if (!isOwner) return <Alert tone="info">Only the store owner can change the store's settings.</Alert>
  if (!setting) return error ? <Alert>{error}</Alert> : <Spinner label="Loading your settings" />

  const current = setting.options.find((o) => o.code === setting.currency)

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageHeader title="Settings" />

      {error && <Alert>{error}</Alert>}
      {saved && <Alert tone="success">{saved}</Alert>}

      <ShopStatusPanel storeId={activeStore.id} />

      <div id="ways-to-pay" className="scroll-mt-20">
        <PaymentMethodsPanel storeId={activeStore.id} currency={setting.currency} />
      </div>

      <section aria-label="Currency" className="rounded-2xl border border-border bg-surface p-5">
        <h2 className="font-display text-base font-bold">Currency</h2>

        {setting.locked ? (
          <div className="mt-2 flex flex-col gap-1 text-sm">
            <p>{current ? `${current.name} (${current.code})` : setting.currency}</p>
            <p className="text-text-secondary">{setting.reason}</p>
          </div>
        ) : (
          <form onSubmit={save} className="mt-4 flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="store-currency" className="text-sm font-medium text-text">
                Currency
              </label>
              <select
                id="store-currency"
                value={choice}
                onChange={(e) => {
                  setChoice(e.target.value)
                  setSaved(null)
                }}
                className="h-11 rounded-control border border-border-input bg-surface px-3.5 text-sm outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30"
              >
                {setting.options.map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.name} ({o.code})
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-text-secondary">
              You can change this until your first sale. Prices you have already entered keep their numbers, so check them after
              switching. Plan and billing are always charged in US dollars.
            </p>
            <div>
              <Button type="submit" disabled={saving || choice === setting.currency}>
                {saving ? 'Saving...' : 'Save currency'}
              </Button>
            </div>
          </form>
        )}
      </section>

      <TaxPanel storeId={activeStore.id} />

      <ContactPanel storeId={activeStore.id} />

      <DirectoryPanel storeId={activeStore.id} />

      <TrendSharingPanel storeId={activeStore.id} />

      <PoliciesPanel storeId={activeStore.id} storeSlug={activeStore.slug} storeName={activeStore.name} />
    </div>
  )
}
