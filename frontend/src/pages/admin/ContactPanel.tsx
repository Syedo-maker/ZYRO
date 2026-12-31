import { useEffect, useState, type FormEvent } from 'react'
import { Panel } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { errorMessage } from '../../lib/ordersApi'
import { storeSettingsApi } from '../../lib/storeSettingsApi'

/** How customers reach the shop: in order emails and on the tracking page. */
export function ContactPanel({ storeId }: { storeId: string }) {
  const [form, setForm] = useState<{ email: string; phone: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    storeSettingsApi
      .contact(storeId)
      .then((c) => setForm({ email: c.contactEmail ?? '', phone: c.contactPhone ?? '' }))
      .catch((e) => setResult({ tone: 'error', text: errorMessage(e, 'Could not load your contact details.') }))
  }, [storeId])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    setBusy(true)
    setResult(null)
    try {
      await storeSettingsApi.setContact(storeId, { contactEmail: form.email.trim() || null, contactPhone: form.phone.trim() || null })
      setResult({ tone: 'success', text: 'Contact details saved.' })
    } catch (err) {
      setResult({ tone: 'error', text: errorMessage(err, 'Could not save your contact details.') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Customer contact">
      {form ? (
        <form onSubmit={save} className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">Shown in order emails and on the tracking page. New orders are emailed to this address, or to yours when it is empty.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input id="contact-email" label="Email" type="email" maxLength={254} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input id="contact-phone" label="Phone or WhatsApp" type="tel" maxLength={40} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          {result && <Alert tone={result.tone}>{result.text}</Alert>}
          <Button type="submit" loading={busy} className="self-start">Save contact details</Button>
        </form>
      ) : result ? <Alert>{result.text}</Alert> : <Spinner label="Loading your contact details" />}
    </Panel>
  )
}
