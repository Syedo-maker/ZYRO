import { useState, type FormEvent } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { useToast } from '../../components/ui/useToast'
import { errorMessage } from '../../lib/ordersApi'
import { posApi } from '../../lib/posApi'
import { whatsappLink } from '../../lib/whatsapp'
import type { Sale } from '../../types/pos'
import { receiptText } from './Receipt'

/** The receipt to the customer's phone or inbox, for whoever does not want paper. */
export function SendReceipt({ sale }: { sale: Sale }) {
  const toast = useToast()
  const [emailing, setEmailing] = useState(false)
  const [email, setEmail] = useState(sale.customer?.email ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const text = receiptText(sale)
  // Without a number WhatsApp asks who to send it to.
  const whatsapp = whatsappLink(sale.customer?.phone, text) ?? `https://wa.me/?text=${encodeURIComponent(text)}`

  async function send(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await posApi.emailReceipt(sale.storeId, sale.id, email.trim())
      toast.success(`Receipt sent to ${email.trim()}`)
      setEmailing(false)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!emailing) {
    return (
      <div className="flex flex-wrap items-center gap-x-5 text-sm">
        <span className="text-text-secondary">Send the receipt by</span>
        <button type="button" onClick={() => setEmailing(true)} className="min-h-11 font-semibold text-brand-ink">Email</button>
        <a href={whatsapp} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-brand-ink">WhatsApp</a>
      </div>
    )
  }
  return (
    <form onSubmit={send} className="flex flex-col gap-2">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Input id="receipt-email" label="Customer's email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <Button type="submit" className="h-11" disabled={busy}>{busy ? 'Sending...' : 'Send'}</Button>
      </div>
      {error && <Alert>{error}</Alert>}
    </form>
  )
}
