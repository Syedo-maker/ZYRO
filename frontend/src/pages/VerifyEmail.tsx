import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Alert } from '../components/ui/Alert'
import { AuthShell, AUTH_TITLE } from '../components/ui/AuthShell'
import { Button, buttonStyles } from '../components/ui/Button'
import { accountDetailsApi } from '../lib/accountApi'
import { homePath } from '../lib/navigation'
import { errorMessage } from '../lib/ordersApi'
import { usePageMeta } from '../lib/pageMeta'

/**
 * Where the link in "Confirm your email" leads. Opening it changes nothing: the person presses the button,
 * so a mail scanner that opens every link confirms nothing. `?store=` is the shop they signed up at.
 */
export function VerifyEmailPage() {
  usePageMeta({ title: 'Confirm your email | ZYRO', description: 'Confirm the email of your ZYRO account.', robots: 'noindex' })
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const store = params.get('store')
  const { user, stores, activeStore, isAuthenticated, refreshUser } = useAuth()
  const [email, setEmail] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      setEmail((await accountDetailsApi.verifyEmail(token)).email)
      if (isAuthenticated) await refreshUser()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const fromShop = store && /^[a-z0-9]{10,40}$/.test(store) ? `/store/${store}` : null
  const next = fromShop ? { to: fromShop, label: 'Go to the shop' } : isAuthenticated ? { to: homePath(user, stores, activeStore), label: 'Continue' } : { to: '/login', label: 'Log in' }
  return (
    <AuthShell>
      <h1 className={AUTH_TITLE}>Confirm your email</h1>
      {email ? (
        <>
          <Alert tone="success">{email} is confirmed.</Alert>
          <Link to={next.to} className={buttonStyles({ className: 'w-full' })}>{next.label}</Link>
        </>
      ) : !token ? (
        <Alert>This page needs the link from the email we sent you. You can ask for a new one from your account.</Alert>
      ) : (
        <>
          {error ? <Alert>{error}</Alert> : <p className="text-sm text-text-secondary">Only confirm if you created this account yourself.</p>}
          <Button type="button" loading={busy} onClick={() => void confirm()}>Confirm email</Button>
        </>
      )}
    </AuthShell>
  )
}
