import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Alert } from '../components/ui/Alert'
import { AuthShell, AUTH_TITLE } from '../components/ui/AuthShell'
import { Button, buttonStyles } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { Spinner } from '../components/ui/Spinner'
import { ACTIVE_STORE_KEY } from '../lib/navigation'
import { errorMessage } from '../lib/ordersApi'
import { usePageMeta } from '../lib/pageMeta'
import { staffApi } from '../lib/staffApi'

type Invite = Awaited<ReturnType<typeof staffApi.readInvite>>

/** Where the link in a staff invitation leads. Opening it changes nothing: the person presses Join. */
export function JoinPage() {
  usePageMeta({ title: 'Join a shop | ZYRO', description: 'Join the team of a shop on ZYRO.', robots: 'noindex' })
  const token = useSearchParams()[0].get('token') ?? ''
  const { user, isLoading, login, logout } = useAuth()
  const [invite, setInvite] = useState<Invite | null>(null)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [joined, setJoined] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    let stopped = false
    staffApi.readInvite(token).then((i) => !stopped && setInvite(i), (e) => !stopped && setError(errorMessage(e)))
    return () => {
      stopped = true
    }
  }, [token])

  async function join(e: FormEvent) {
    e.preventDefault()
    if (!invite) return
    setBusy(true)
    setError(null)
    try {
      const { storeId, email, role } = await staffApi.join(invite.needsPassword ? { token, name: name.trim(), password } : { token })
      if (invite.needsPassword) await login({ email, password })
      else if (user?.email !== email) {
        // Not their account on this browser: they log in to the right one.
        if (user) await logout()
        return setJoined(true)
      }
      try {
        localStorage.setItem(ACTIVE_STORE_KEY, storeId)
      } catch {
        // Storage switched off: their first shop opens.
      }
      // A full load, so the new shop is in their list.
      window.location.assign(role === 'cashier' ? `/pos/${storeId}` : '/admin/dashboard')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell>
      <h1 className={AUTH_TITLE}>{invite ? `Join ${invite.shop}` : 'Join a shop'}</h1>
      {!token ? (
        <Alert>This page needs the link from your invitation email.</Alert>
      ) : joined && invite ? (
        <>
          <Alert tone="success">You are on the team.</Alert>
          <Link to="/login" className={buttonStyles({ className: 'w-full' })}>Log in</Link>
        </>
      ) : !invite || isLoading ? (
        error ? <Alert>{error}</Alert> : <Spinner label="Opening your invitation" />
      ) : (
        <form onSubmit={(e) => void join(e)} className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">
            As a {invite.role}, with {invite.email}.
          </p>
          {invite.needsPassword && (
            <>
              <Input id="name" label="Your name" required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              {/* For password managers, which save the email next to the new password. */}
              <input type="email" name="email" autoComplete="username" value={invite.email} readOnly hidden />
              <Input id="password" label="Choose a password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </>
          )}
          {error && <Alert>{error}</Alert>}
          <Button type="submit" loading={busy}>Join the team</Button>
        </form>
      )}
    </AuthShell>
  )
}
