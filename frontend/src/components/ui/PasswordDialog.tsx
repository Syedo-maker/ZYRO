import { useState, type FormEvent, type ReactNode } from 'react'
import { errorMessage } from '../../lib/ordersApi'
import { Alert } from './Alert'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { Input } from './Input'

/** For what cannot be taken back lightly: says what will happen, and asks for the password. */
export function PasswordDialog({ title, action, children, onConfirm, onClose }: { title: string; action: string; children: ReactNode; onConfirm: (password: string) => Promise<void>; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onConfirm(password)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }
  return (
    <Dialog open title={title} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="text-text-secondary">{children}</div>
        <Input id="confirm-password" label="Your password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" loading={busy}>{action}</Button>
        </div>
      </form>
    </Dialog>
  )
}
