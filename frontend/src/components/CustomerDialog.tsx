import { useState, type FormEvent } from 'react'
import { customersApi } from '../lib/customersApi'
import { errorMessage } from '../lib/ordersApi'
import type { Customer } from '../types/customers'
import { Alert } from './ui/Alert'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { Input } from './ui/Input'

/** Adds a customer, or changes one's contact details. */
export function CustomerDialog({ storeId, customer, onClose, onSaved }: { storeId: string; customer?: Customer; onClose: () => void; onSaved: (c: Customer) => void }) {
  const [name, setName] = useState(customer?.name ?? '')
  const [phone, setPhone] = useState(customer?.phone ?? '')
  const [email, setEmail] = useState(customer?.email ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    // An address they sign in with is theirs to change, so it is not sent.
    const body = { name: name.trim() || null, phone: phone.trim() || null, ...(customer?.hasAccount ? {} : { email: email.trim() || null }) }
    try {
      onSaved(customer ? await customersApi.update(storeId, customer.id, body) : await customersApi.create(storeId, body))
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={onClose} title={customer ? 'Edit customer' : 'Add customer'}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Input id="customer-name" label="Name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <Input id="customer-phone" label="Phone" type="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Input id="customer-email" label="Email" type="email" maxLength={254} readOnly={customer?.hasAccount} value={email} onChange={(e) => setEmail(e.target.value)} />
        {customer?.hasAccount && <p className="-mt-2 text-sm text-text-secondary">They sign in with this email, so only they can change it.</p>}
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Close</Button>
          <Button type="submit" loading={busy} disabled={!name.trim() && !phone.trim() && !email.trim()}>{customer ? 'Save customer' : 'Add customer'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
