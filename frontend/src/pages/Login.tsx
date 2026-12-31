import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { TwoFactorStep, type Challenge } from '../components/account/TwoFactorStep'
import { AuthShell, AUTH_LINK, AUTH_TITLE } from '../components/ui/AuthShell'
import { authErrorMessage } from '../lib/apiClient'
import { landingPathFor, rememberedExperience } from '../lib/experience'
import { usePageMeta } from '../lib/pageMeta'
import { ACTIVE_STORE_KEY, homeAfterLogin, homePath } from '../lib/navigation'
import type { User } from '../types/api'
import type { MyStore } from '../types/store'

export function LoginPage() {
  usePageMeta({ title: 'Log in | ZYRO', description: 'Log in to your ZYRO shop.' })
  const { login, isLoading, isAuthenticated, user, stores, activeStore } = useAuth()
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
  // Two-step login is on: the password was right, now a code.
  const [challenge, setChallenge] = useState<Challenge | null>(null)

  function land(session: { user: User; stores: MyStore[] }) {
    // A platform admin with no shop of their own starts in the platform area.
    if (session.user.platformAdmin && session.stores.length === 0) return navigate(returnTo ?? '/admin/platform')
    // Issue 2: a shopper logging in has no shop, so the dashboard is the wrong place to land.
    const preference = session.user.preferredExperience ?? rememberedExperience()
    // Store members start at their home, like the logo: the dashboard, or the register for a Cashier.
    let picked: string | null = null
    try {
      picked = localStorage.getItem(ACTIVE_STORE_KEY)
    } catch {
      // Storage switched off: the first store is used.
    }
    const home = preference === 'shopper' ? null : homeAfterLogin(session.stores, picked)
    navigate(returnTo ?? home ?? landingPathFor({ hasStore: session.stores.length > 0, preference }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    setSigningIn(true)
    try {
      const result = await login({ email, password })
      if ('twoFactorRequired' in result) {
        setChallenge(result)
        setPassword('')
      } else land(result)
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  // Already signed in (Prompt 9): no second login form, straight to where they belong.
  if (!isLoading && isAuthenticated && !signingIn) return <Navigate to={returnTo ?? homePath(user, stores, activeStore)} replace />

  if (challenge) {
    return (
      <AuthShell>
        <TwoFactorStep challenge={challenge} onDone={land} onRestart={() => setChallenge(null)} />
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
          Don&apos;t have a shop yet?{' '}
          <Link to="/register" className={AUTH_LINK}>
            Create one
          </Link>
        </p>
    </AuthShell>
  )
}
