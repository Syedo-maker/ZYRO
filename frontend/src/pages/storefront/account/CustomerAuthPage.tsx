import { useState, type FormEvent } from 'react'
import { endSentence } from '../../../lib/text'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { BackLink } from '../../../components/nav/BackLink'
import { useAuth } from '../../../context/AuthContext'
import { useStore } from '../../../context/StoreContext'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { authErrorMessage } from '../../../lib/apiClient'
import { usePageMeta } from '../../../lib/pageMeta'
import { SessionPending } from '../../../components/ui/RequestStates'

/** Only ever send the shopper back to a page of this store, never to an address taken from the link. */
function safeNext(next: string | null, storeId: string): string | null {
  return next && next.startsWith(`/store/${storeId}/`) && !next.startsWith('//') ? next : null
}

/** Sign in or create an account at a store. The same page serves both, chosen by `mode`. */
export function CustomerAuthPage({ mode }: { mode: 'login' | 'register' }) {
  const store = useStore()
  usePageMeta({ title: `${mode === 'login' ? 'Sign in' : 'Create an account'} | ${store.name}`, description: `Your account at ${store.name}.`, robots: 'noindex' })
  const { login, registerCustomer, isAuthenticated, isLoading } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'), store.id)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const register = mode === 'register'
  const where = next ?? `/store/${store.id}/account`
  const suffix = next ? `?next=${encodeURIComponent(next)}` : ''

  if (isLoading) return <SessionPending inline label="Loading" />
  if (isAuthenticated) return <Navigate to={where} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      if (register) await registerCustomer({ email, password, name: name.trim() || undefined })
      // A platform admin with two-step login gets no session here: the code step is on /login only.
      else if ('twoFactorRequired' in (await login({ email, password }))) {
        setError('A platform admin with two-step login signs in on the main sign-in page (/login).')
        setBusy(false)
        return
      }
      navigate(where)
    } catch (err) {
      setError(authErrorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-3xl border border-border bg-surface p-8 shadow-lg sm:p-10">
      <BackLink to={`/store/${store.id}`} label="Back to the shop" className="mb-3" />
      <h1 className="font-serif text-h2 font-normal italic leading-tight">{register ? 'Create your account' : 'Sign in'}</h1>
      <p className="mt-1 text-sm text-text-secondary">
        {register
          ? `Track your orders and review what you buy at ${store.name}. You can also check out as a guest without an account.`
          : `Welcome back to ${endSentence(store.name)}`}
      </p>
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
          {busy ? (register ? 'Creating account...' : 'Signing in...') : register ? 'Create account' : 'Sign in'}
        </Button>
      </form>
      <p className="mt-5 text-center text-sm text-text-secondary">
        {register ? 'Already have an account? ' : 'New here? '}
        <Link to={`/store/${store.id}/account/${register ? 'login' : 'register'}${suffix}`} className="font-semibold text-brand-ink">
          {register ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </div>
  )
}
