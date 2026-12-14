import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { AuthShell, AUTH_LINK, AUTH_TITLE } from '../components/ui/AuthShell'
import { ApiError, authErrorMessage } from '../lib/apiClient'
import { cleanAppCode } from '../lib/adminSecurityApi'
import { landingPathFor, rememberedExperience } from '../lib/experience'
import { usePageMeta } from '../lib/pageMeta'
import { ACTIVE_STORE_KEY, homePath, registerAfterLogin } from '../lib/navigation'
import type { User } from '../types/api'
import type { MyStore } from '../types/store'

export function LoginPage() {
  usePageMeta({ title: 'Log in | ZYRO', description: 'Log in to your ZYRO shop.' })
  const { login, completeTwoFactor, isLoading, isAuthenticated, user, stores, activeStore } = useAuth()
  // Set once this page starts a sign-in, so its own redirect below never races land().
  const [signingIn, setSigningIn] = useState(false)
  const navigate = useNavigate()
  // Where to go after signing in, when a dashboard page sent the visitor here. Only a path inside the
  // dashboard is followed, never another site.
  const from = (useLocation().state as { from?: unknown } | null)?.from
  const returnTo = typeof from === 'string' && from.startsWith('/admin/') && !from.startsWith('//') ? from : null
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // A platform admin with two-step login on (2026-12): the password was right, now a code.
  const [challenge, setChallenge] = useState<string | null>(null)
  const [useRecovery, setUseRecovery] = useState(false)
  const [code, setCode] = useState('')

  function land(session: { user: User; stores: MyStore[] }) {
    // A platform admin with no shop of their own starts in the platform area.
    if (session.user.platformAdmin && session.stores.length === 0) return navigate(returnTo ?? '/admin/platform')
    // Issue 2: a shopper logging in has no shop, so the dashboard is the wrong place to land.
    const preference = session.user.preferredExperience ?? rememberedExperience()
    // A Cashier only sells at the counter, so they start at the register (unless they came to shop).
    let picked: string | null = null
    try {
      picked = localStorage.getItem(ACTIVE_STORE_KEY)
    } catch {
      // Storage switched off: the first store is used.
    }
    const register = preference === 'shopper' ? null : registerAfterLogin(session.stores, picked)
    navigate(returnTo ?? register ?? landingPathFor({ hasStore: session.stores.length > 0, preference }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    setSigningIn(true)
    try {
      const result = await login({ email, password })
      if ('twoFactorRequired' in result) {
        setChallenge(result.challenge)
        setPassword('')
      } else land(result)
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCode(e: FormEvent) {
    e.preventDefault()
    if (!challenge) return
    setError(null)
    setSubmitting(true)
    setSigningIn(true)
    try {
      land(await completeTwoFactor(challenge, useRecovery ? { recoveryCode: code.trim() } : { code: cleanAppCode(code) }))
    } catch (err) {
      // The server says exactly what went wrong with the code (wrong, expired, too many tries).
      const message = err instanceof ApiError && err.detail ? err.detail : authErrorMessage(err)
      setError(message)
      setCode('')
      // An expired challenge means starting again from the password.
      if (/took too long|not valid/.test(message)) setChallenge(null)
    } finally {
      setSubmitting(false)
    }
  }

  // Already signed in (Prompt 9): no second login form, straight to where they belong.
  if (!isLoading && isAuthenticated && !signingIn) return <Navigate to={returnTo ?? homePath(user, stores, activeStore)} replace />

  if (challenge) {
    return (
      <AuthShell>
        <div>
          <h1 className={AUTH_TITLE}>Two-step login</h1>
          <p className="mt-2 text-sm text-text-secondary">
            {useRecovery ? 'Enter one of your recovery codes. Each one works once.' : 'Enter the 6-digit code from your authenticator app.'}
          </p>
        </div>
        <form onSubmit={handleCode} className="flex flex-col gap-4">
          {useRecovery ? (
            <Input id="recoveryCode" label="Recovery code" required autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCDE-FGHJK" />
          ) : (
            <Input
              id="code"
              label="Code from your app"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={7}
              value={code}
              onChange={(e) => setCode(cleanAppCode(e.target.value))}
              autoFocus
            />
          )}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button type="submit" loading={submitting}>
            {submitting ? 'Checking…' : 'Sign in'}
          </Button>
        </form>
        <div className="flex flex-col items-center gap-2 text-sm text-text-secondary">
          <button
            type="button"
            onClick={() => {
              setUseRecovery((v) => !v)
              setCode('')
              setError(null)
            }}
            className={AUTH_LINK}
          >
            {useRecovery ? 'Use a code from my app instead' : 'Lost your phone? Use a recovery code'}
          </button>
          <button
            type="button"
            onClick={() => {
              setChallenge(null)
              setError(null)
            }}
            className="underline-offset-4 hover:text-text hover:underline"
          >
            Start again
          </button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
        <div>
          <h1 className={AUTH_TITLE}>Log in</h1>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Input
            id="email"
            type="email"
            label="Email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
          <Input
            id="password"
            type="password"
            label="Password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          <div className="-mt-2 text-right">
            <Link to="/forgot-password" className="text-sm font-semibold text-text-secondary underline-offset-4 hover:text-text hover:underline">
              Forgot password?
            </Link>
          </div>

          {error && <p role="alert" className="text-sm text-danger">{error}</p>}

          <Button type="submit" disabled={submitting}>
            {submitting ? 'Logging in…' : 'Log in'}
          </Button>
        </form>

        <p className="text-sm text-text-secondary text-center">
          Don&apos;t have a store yet?{' '}
          <Link to="/register" className={AUTH_LINK}>
            Create one
          </Link>{' '}
          or{' '}
          <Link to="/shop" className={AUTH_LINK}>
            browse shops
          </Link>
        </p>
        <p className="text-center text-xs text-text-muted">
          <Link to="/platform-admin/recover" className="underline-offset-4 hover:text-text hover:underline">
            Platform admin? Get back into your account
          </Link>
        </p>
    </AuthShell>
  )
}
