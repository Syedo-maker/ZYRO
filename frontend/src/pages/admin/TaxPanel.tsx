import { useEffect, useState, type FormEvent } from 'react'
import { Panel } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { FIELD, Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { errorMessage } from '../../lib/ordersApi'
import { storeSettingsApi } from '../../lib/storeSettingsApi'

/** The shop's sales tax, online and at the register. Orders already placed keep the tax they were placed with. */
export function TaxPanel({ storeId }: { storeId: string }) {
  const [form, setForm] = useState<{ rate: string; included: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    storeSettingsApi
      .tax(storeId)
      .then((t) => setForm({ rate: String(t.taxRate), included: t.pricesIncludeTax }))
      .catch((e) => setResult({ tone: 'error', text: errorMessage(e, 'Could not load your tax settings.') }))
  }, [storeId])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    setBusy(true)
    setResult(null)
    try {
      const saved = await storeSettingsApi.setTax(storeId, { taxRate: Number(form.rate) || 0, pricesIncludeTax: form.included })
      setForm({ rate: String(saved.taxRate), included: saved.pricesIncludeTax })
      setResult({ tone: 'success', text: 'Tax saved.' })
    } catch (err) {
      setResult({ tone: 'error', text: errorMessage(err, 'Could not save the tax.') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Tax">
      {form ? (
        <form onSubmit={save} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input id="tax-rate" label="Tax rate (%)" type="number" inputMode="decimal" min={0} max={100} step="0.01" required value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} />
            {Number(form.rate) > 0 && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="tax-included" className="text-sm font-medium">Your prices</label>
                <select id="tax-included" value={form.included ? 'included' : 'added'} onChange={(e) => setForm({ ...form, included: e.target.value === 'included' })} className={`h-11 border-border-input ${FIELD}`}>
                  <option value="included">Already include tax</option>
                  <option value="added">Tax is added at checkout</option>
                </select>
              </div>
            )}
          </div>
          {result && <Alert tone={result.tone}>{result.text}</Alert>}
          <Button type="submit" loading={busy} className="self-start">Save tax</Button>
        </form>
      ) : result ? <Alert>{result.text}</Alert> : <Spinner label="Loading your tax settings" />}
    </Panel>
  )
}
