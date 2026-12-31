import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { SaveBar } from '../../components/page/SaveBar'
import { Alert } from '../../components/ui/Alert'
import { FIELD, Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { errorMessage } from '../../lib/ordersApi'
import { paymentsApi, type PaymentSettings } from '../../lib/paymentsApi'
import { OwnerOnly } from './OwnerOnly'

const RISKY = [
  { value: 'none', label: 'Offer cash to everyone' },
  { value: 'high', label: 'No cash for high-risk orders (recommended)' },
  { value: 'medium', label: 'No cash for medium or high-risk orders' },
  { value: 'low', label: 'No cash at all' },
]

/** One way to pay: a switch, what it means, and its details while it is on. */
function Way({ id, label, note, on, onChange, children }: { id: string; label: string; note: string; on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
      <div>
        <label htmlFor={id} className="flex min-h-11 items-center gap-3 text-lg font-bold tracking-tight">
          <input id={id} type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5" />
          {label}
        </label>
        <p className="text-sm text-text-secondary">{note}</p>
      </div>
      {on && children}
    </div>
  )
}

/** The fields a person edits here, as they are sent. Money left empty means no limit. */
function editable(s: PaymentSettings) {
  const money = (v: string | null) => (v === null || v === '' ? null : Number(v))
  return {
    codEnabled: s.codEnabled,
    codMinAmount: money(s.codMinAmount),
    codMaxAmount: money(s.codMaxAmount),
    codBlockBand: s.codBlockBand,
    codAdvancePercent: Number(s.codAdvancePercent),
    bankTransferEnabled: s.bankTransferEnabled,
    bankAccountName: s.bankAccountName,
    bankAccountNumber: s.bankAccountNumber,
    bankName: s.bankName,
    bankInstructions: s.bankInstructions,
  }
}

function WaysToPayForm({ storeId }: { storeId: string }) {
  const toast = useToast()
  const [saved, setSaved] = useState<PaymentSettings | null>(null)
  const [form, setForm] = useState<PaymentSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { settings } = await paymentsApi.settings(storeId)
    setSaved(settings)
    setForm(settings)
  }, [storeId])
  useEffect(() => {
    load().catch((e) => setError(errorMessage(e, 'Could not load your ways to pay.')))
  }, [load])

  if (!saved || !form) return error ? <Alert>{error}</Alert> : <Spinner label="Loading your ways to pay" />

  const set = (change: Partial<PaymentSettings>) => setForm({ ...form, ...change })
  const changed = JSON.stringify(editable(form)) !== JSON.stringify(editable(saved))

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    setBusy(true)
    setError(null)
    try {
      await paymentsApi.updateSettings(storeId, editable(form))
      await load()
      toast.success('Ways to pay saved')
    } catch (err) {
      setError(errorMessage(err, 'Could not save your ways to pay.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5">
      <Way id="cod-enabled" label="Cash on delivery" note="The customer pays the courier. An order counts as paid once you mark the cash collected." on={form.codEnabled} onChange={(v) => set({ codEnabled: v })}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input id="cod-min" label="Smallest order (optional)" type="number" inputMode="decimal" min={0} step="0.01" value={form.codMinAmount ?? ''} onChange={(e) => set({ codMinAmount: e.target.value || null })} />
          <Input id="cod-max" label="Largest order (optional)" type="number" inputMode="decimal" min={0} step="0.01" value={form.codMaxAmount ?? ''} onChange={(e) => set({ codMaxAmount: e.target.value || null })} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cod-band" className="text-sm font-medium">When an order looks risky</label>
            <select id="cod-band" value={form.codBlockBand} onChange={(e) => set({ codBlockBand: e.target.value })} className={`h-11 w-full border-border-input ${FIELD}`}>
              {RISKY.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          <Input id="cod-advance" label="Deposit on a risky order (%)" type="number" inputMode="numeric" min={0} max={90} value={form.codAdvancePercent} onChange={(e) => set({ codAdvancePercent: Number(e.target.value) })} />
        </div>
        <p className="text-sm text-text-secondary">Risk comes from the order and past deliveries to that phone number, never from the customer's name or area.</p>
      </Way>

      <Way id="bank-enabled" label="Bank or wallet transfer" note="The customer sends the money and uploads the receipt. You accept or refuse it." on={form.bankTransferEnabled} onChange={(v) => set({ bankTransferEnabled: v })}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input id="bank-name" label="Bank or wallet" maxLength={120} value={form.bankName ?? ''} onChange={(e) => set({ bankName: e.target.value || null })} />
          <Input id="bank-account-name" label="Account name" maxLength={120} value={form.bankAccountName ?? ''} onChange={(e) => set({ bankAccountName: e.target.value || null })} />
          <Input id="bank-account-number" label="Account number or IBAN" maxLength={64} value={form.bankAccountNumber ?? ''} onChange={(e) => set({ bankAccountNumber: e.target.value || null })} />
          <Input id="bank-instructions" label="Note to the customer (optional)" maxLength={1000} value={form.bankInstructions ?? ''} onChange={(e) => set({ bankInstructions: e.target.value || null })} />
        </div>
      </Way>

      <SaveBar changed={changed} busy={busy} error={error} onDiscard={() => { setForm(saved); setError(null) }} />
    </form>
  )
}

/** How customers pay: cash to the courier, or a transfer to the shop's own account. */
export function WaysToPayPage() {
  return <OwnerOnly title="Ways to pay">{(shop) => <WaysToPayForm key={shop.id} storeId={shop.id} />}</OwnerOnly>
}
