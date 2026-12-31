import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext'
import { useStore } from '../../../context/StoreContext'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { TwoFactorStep, type Challenge } from '../../../components/account/TwoFactorStep'
import { authErrorMessage } from '../../../lib/apiClient'
import { usePageMeta } from '../../../lib/pageMeta'
import { SessionPending } from '../../../components/ui/RequestStates'

/** Only ever send the shopper back to a page of this store, never to an address taken from the link. */
function safeNext(next: string | null, slug: string): string | null {
  return next && next.startsWith(`/store/${slug}/`) && !next.startsWith('//') ? next : null
}

/** Sign in or create an account at a store. The same page serves both, chosen by `mode`. */
export function CustomerAuthPage({ mode }: { mode: 'login' | 'register' }) {
  const store = useStore()
  usePageMeta({ title: `${mode === 'login' ? 'Log in' : 'Create an account'} | ${store.name}`, description: `Your account at ${store.name}.`, robots: 'noindex' })
  const { login, registerCustomer, isAuthenticated, isLoading } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'), store.slug)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const register = mode === 'register'
  const where = next ?? `/store/${store.slug}/account`
  const suffix = next ? `?next=${encodeURIComponent(next)}` : ''

  if (isLoading) return <SessionPending inline label="Loading" />
  if (isAuthenticated) return <Navigate to={where} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      if (register) await registerCustomer({ email, password, name: name.trim() || undefined, storeId: store.id })
      else {
        const result = await login({ email, password })
        if ('twoFactorRequired' in result) {
          setChallenge(result)
          setBusy(false)
          return
        }
      }
      navigate(where)
    } catch (err) {
      setError(authErrorMessage(err))
      setBusy(false)
    }
  }

  if (challenge) {
    return (
      <div className="w-full max-w-md">
        <TwoFactorStep challenge={challenge} onDone={() => navigate(where)} onRestart={() => setChallenge(null)} />
      </div>
    )
  }

  return (
    <div className="w-full max-w-md">
      <h1 className="title">{register ? 'Create your account' : 'Log in'}</h1>
      {register && (
        <p className="mt-3 text-sm text-text-secondary">Track your orders and review what you buy. You can also check out without an account.</p>
      )}
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        {register && <Input id="name" label="Name (optional)" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}
        <Input id="email" type="email" label="Email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input
          id="password"
          type="password"
          label={register ? 'Password (at least 8 characters)' : 'Password'}
          required
          minLength={register ? 8 : undefined}
          maxLength={72}
          autoComplete={register ? 'new-password' : 'current-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {!register && (
          <div className="-mt-2 text-right">
            <Link to={`/forgot-password?store=${store.id}`} className="text-sm font-semibold text-text-secondary underline-offset-4 hover:text-text hover:underline">
              Forgot password?
            </Link>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy} className="h-12">
          {busy ? (register ? 'Creating account...' : 'Logging in...') : register ? 'Create account' : 'Log in'}
        </Button>
      </form>
      <p className="mt-5 text-center text-sm text-text-secondary">
        {register ? 'Already have an account? ' : 'New here? '}
        <Link to={`/store/${store.slug}/account/${register ? 'login' : 'register'}${suffix}`} className="font-semibold text-brand-ink">
          {register ? 'Log in' : 'Create an account'}
        </Link>
      </p>
    </div>
  )
}
