import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { accountDetailsApi } from '../../lib/accountApi'
import { errorMessage } from '../../lib/ordersApi'
import { twoFactorApi, type TwoFactorStatus } from '../../lib/securityApi'
import { ExportButton } from '../page/ExportButton'
import { Panel } from '../page/PageHeader'
import { Alert } from '../ui/Alert'
import { Button, rowActionStyles } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Input } from '../ui/Input'
import { PasswordDialog } from '../ui/PasswordDialog'
import { useToast } from '../ui/useToast'
import { Devices } from './Devices'
import { TwoFactorDialog } from './TwoFactorDialog'

type Editing = 'name' | 'email' | 'password'

/** A form in a dialog: Save sends it, a refusal is shown above the button, success closes it. */
function EditForm({ save, action, onDone, onCancel, children }: { save: () => Promise<string>; action: string; onDone: (message: string) => void; onCancel: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onDone(await save())
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {children}
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={busy}>{action}</Button>
      </div>
    </form>
  )
}

function NameForm(props: { onDone: (m: string) => void; onCancel: () => void }) {
  const { user } = useAuth()
  const [name, setName] = useState(user?.name ?? '')
  return (
    <EditForm {...props} action="Save name" save={async () => (await accountDetailsApi.setName(name), 'Name saved')}>
      <Input id="account-name" label="Name" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
    </EditForm>
  )
}

function EmailForm({ storeId, ...props }: { storeId?: string; onDone: (m: string) => void; onCancel: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  return (
    <EditForm {...props} action="Send link" save={async () => `We sent a link to ${(await accountDetailsApi.changeEmail({ email, password, storeId })).email}`}>
      <p className="text-sm text-text-secondary">Your email changes when you open the link we send to the new one.</p>
      <Input id="account-email" label="New email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <Input id="account-email-password" label="Your password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
    </EditForm>
  )
}

function PasswordForm(props: { onDone: (m: string) => void; onCancel: () => void }) {
  const [currentPassword, setCurrent] = useState('')
  const [newPassword, setNew] = useState('')
  return (
    <EditForm {...props} action="Change password" save={async () => (await accountDetailsApi.changePassword({ currentPassword, newPassword }), 'Password changed')}>
      <p className="text-sm text-text-secondary">Your other devices will be logged out.</p>
      <Input id="account-current" label="Current password" type="password" required autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} />
      <Input id="account-new" label="New password (at least 8 characters)" type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={newPassword} onChange={(e) => setNew(e.target.value)} />
    </EditForm>
  )
}

/** For the people who run shops; a shopper's account page leaves it out. */
function TwoStepRow({ className, canTurnOff }: { className: string; canTurnOff: boolean }) {
  const toast = useToast()
  const [status, setStatus] = useState<TwoFactorStatus | null>(null)
  const [open, setOpen] = useState(false)
  const load = useCallback(() => twoFactorApi.status().then(setStatus, () => setStatus(null)), [])
  useEffect(() => {
    void load()
  }, [load])
  if (!status || !(status.available || status.enabled)) return null
  return (
    <div className={className}>
      <div>
        <dt className="font-medium">Two-step login</dt>
        <dd className="text-sm text-text-secondary">{status.enabled ? 'On' : 'Ask for a code from your phone after your password'}</dd>
      </div>
      <dd>
        <button type="button" onClick={() => setOpen(true)} aria-label={status.enabled ? 'Change two-step login' : 'Turn on two-step login'} className={rowActionStyles()}>{status.enabled ? 'Change' : 'Turn on'}</button>
      </dd>
      {open && (
        <TwoFactorDialog
          status={status}
          canTurnOff={canTurnOff}
          onClose={(changed) => {
            setOpen(false)
            if (changed) toast.success(changed)
            void load()
          }}
        />
      )}
    </div>
  )
}

/** A copy of everything ZYRO holds about them, and leaving. */
function YourData() {
  const { logout } = useAuth()
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  return (
    <Panel title="Your data">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <ExportButton type="json" path="/users/me/data" name="my-zyro-data" what="your data" />
        <button type="button" className={rowActionStyles('danger')} onClick={() => setAsking(true)}>Delete account</button>
      </div>
      {asking && (
        <PasswordDialog
          title="Delete your account?"
          action="Delete account"
          onClose={() => setAsking(false)}
          onConfirm={async (password) => {
            await accountDetailsApi.remove(password)
            toast.success('Your account is deleted')
            await logout()
          }}
        >
          Your name, email, phone and addresses are deleted from every shop, for good. This cannot be undone.
        </PasswordDialog>
      )}
    </Panel>
  )
}

const TITLES: Record<Editing, string> = { name: 'Change name', email: 'Change email', password: 'Change password' }

/** The signed-in person's name, email, password, devices and data: in the dashboard, and on a shopper's account page (with the shop's id). */
export function AccountDetails({ storeId }: { storeId?: string }) {
  const { user, refreshUser } = useAuth()
  const toast = useToast()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!user) return null

  async function sendLink() {
    setSending(true)
    setError(null)
    try {
      toast.success(`We sent a link to ${(await accountDetailsApi.sendLink(storeId)).email}`)
    } catch (e) {
      setError(errorMessage(e, 'Could not send the link.'))
    } finally {
      setSending(false)
    }
  }
  function done(message: string) {
    setEditing(null)
    toast.success(message)
    void refreshUser()
  }
  const form = { onDone: done, onCancel: () => setEditing(null) }
  const waiting = user.pendingEmail ? `Open the link we sent to ${user.pendingEmail} to change it.` : user.emailVerified === false ? 'Not confirmed. Open the link we sent you.' : null
  const change = (what: Editing) => (
    <button type="button" onClick={() => setEditing(what)} aria-label={TITLES[what]} className={rowActionStyles()}>Change</button>
  )
  const row = 'flex items-start justify-between gap-4 border-t border-border py-4 first:border-0 first:pt-0 last:pb-0'
  return (
    <>
    <Panel title="Your details">
      {error && <Alert>{error}</Alert>}
      <dl>
        <div className={row}>
          <div className="min-w-0">
            <dt className="text-sm text-text-secondary">Name</dt>
            <dd className="break-words font-medium">{user.name ?? 'Not set'}</dd>
          </div>
          {change('name')}
        </div>
        <div className={row}>
          <div className="min-w-0">
            <dt className="text-sm text-text-secondary">Email</dt>
            <dd className="break-words font-medium">{user.email}</dd>
            {waiting && (
              <dd className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
                <span className="break-words text-text-secondary">{waiting}</span>
                <button type="button" onClick={() => void sendLink()} disabled={sending} className={rowActionStyles()}>Send it again</button>
              </dd>
            )}
          </div>
          {!user.platformAdmin && change('email')}
        </div>
        <div className={row}>
          <div>
            <dt className="font-medium">Password</dt>
            {user.platformAdmin && (
              <dd className="text-sm text-text-secondary">
                Change it with a <Link to="/forgot-password" className="underline underline-offset-4">reset link</Link>.
              </dd>
            )}
          </div>
          {!user.platformAdmin && change('password')}
        </div>
        {!storeId && <TwoStepRow className={row} canTurnOff={!user.platformAdmin} />}
      </dl>
      <Dialog open={editing !== null} title={editing ? TITLES[editing] : ''} onClose={() => setEditing(null)}>
        {editing === 'name' && <NameForm {...form} />}
        {editing === 'email' && <EmailForm {...form} storeId={storeId} />}
        {editing === 'password' && <PasswordForm {...form} />}
      </Dialog>
    </Panel>
    {!storeId && <Devices />}
    {!user.platformAdmin && <YourData />}
    </>
  )
}
