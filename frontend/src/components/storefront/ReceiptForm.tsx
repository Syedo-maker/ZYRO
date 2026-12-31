import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../lib/ordersApi'
import { paymentsApi } from '../../lib/paymentsApi'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { UploadsDemoNotice } from '../ui/UploadsDemoNotice'

/** The shopper sends a picture of their bank transfer, for the shop to check. */
export function ReceiptForm({ storeId, orderId, onSent }: { storeId: string; orderId: string; onSent: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null)
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send(e: FormEvent) {
    e.preventDefault()
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const { key } = await paymentsApi.uploadProofImage(storeId, orderId, file)
      await paymentsApi.submitProof(storeId, orderId, { imageKey: key, declaredAmount: Number(amount), declaredReference: reference.trim() || undefined })
      await onSent()
    } catch (err) {
      setError(errorMessage(err, 'Could not send your receipt.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={send} aria-label="Send your receipt" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="proof-file" className="text-sm font-medium text-text">Screenshot</label>
        <input
          id="proof-file"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="w-full min-w-0 max-w-full text-sm text-text-secondary file:mr-3 file:h-10 file:cursor-pointer file:rounded-full file:border file:border-text/25 file:bg-transparent file:px-4 file:text-sm file:font-semibold file:text-text hover:file:border-text/60"
        />
        <UploadsDemoNotice />
      </div>
      <Input id="proof-amount" label="Amount you sent" type="number" min={0} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
      <Input id="proof-reference" label="Transfer reference (helps the shop find it)" maxLength={64} value={reference} onChange={(e) => setReference(e.target.value)} />
      {error && <Alert>{error}</Alert>}
      <Button type="submit" disabled={busy || !file || !amount}>{busy ? 'Sending...' : 'Send receipt'}</Button>
    </form>
  )
}
