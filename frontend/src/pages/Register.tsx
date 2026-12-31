import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, Link, useNavigate } from 'react-router-dom'
import { homePath } from '../lib/navigation'
import { useAuth } from '../context/AuthContext'
import { saveExperience } from '../lib/experience'
import { Button } from '../components/ui/Button'
import { FIELD, Input } from '../components/ui/Input'
import { AuthShell, AUTH_LINK, AUTH_TITLE } from '../components/ui/AuthShell'
import { authErrorMessage } from '../lib/apiClient'
import { DEFAULT_STORE_CURRENCY, STORE_CURRENCIES } from '../lib/currencies'
import { usePageMeta } from '../lib/pageMeta'
import { directoryApi } from '../lib/directoryApi'
import { cleanSlugInput, isValidSlug, slugify, storeLink } from '../lib/storeSlug'

/** What the address field says about the address typed so far. */
type SlugCheck = 'idle' | 'short' | 'checking' | 'available' | 'taken' | 'invalid'
const SLUG_MESSAGES: Record<Exclude<SlugCheck, 'idle'>, { text: string; className: string }> = {
  short: { text: 'Use at least 3 letters, numbers or dashes.', className: 'text-text-secondary' },
  checking: { text: 'Checking…', className: 'text-text-secondary' },
  available: { text: 'available', className: 'text-success' },
  taken: { text: 'already taken', className: 'text-danger' },
  invalid: { text: 'This address cannot be used. Try another.', className: 'text-danger' },
}

export function RegisterPage() {
  usePageMeta({ title: 'Start your free shop | ZYRO', description: 'Open a free online shop on ZYRO, with AI built in.' })
  const { register, isLoading, isAuthenticated, user, stores, activeStore } = useAuth()
  // Set once this page starts registering, so its own redirect below never races the navigate after it.
  const [registering, setRegistering] = useState(false)
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [storeName, setStoreName] = useState('')
  const [storeSlug, setStoreSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [slugCheck, setSlugCheck] = useState<{ slug: string; state: SlugCheck }>({ slug: '', state: 'idle' })
  const [currency, setCurrency] = useState<string>(DEFAULT_STORE_CURRENCY)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function handleStoreNameChange(value: string) {
    setStoreName(value)
    if (!slugTouched) setStoreSlug(slugify(value))
  }

  // Availability, checked a moment after typing stops. Registering checks again on the server, so this
  // is only a hint; an answer for an address the owner has since changed is ignored.
  useEffect(() => {
    if (!isValidSlug(storeSlug)) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      directoryApi.slugAvailability(storeSlug).then(
        (r) => !cancelled && setSlugCheck({ slug: storeSlug, state: r.available ? 'available' : r.reason === 'taken' ? 'taken' : 'invalid' }),
        () => !cancelled && setSlugCheck({ slug: storeSlug, state: 'idle' }),
      )
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [storeSlug])
  const slugState: SlugCheck = !storeSlug ? 'idle' : !isValidSlug(storeSlug) ? (storeSlug.length < 3 ? 'short' : 'invalid') : slugCheck.slug === storeSlug ? slugCheck.state : 'checking'

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    setRegistering(true)
    try {
      await register({ email, password, storeName, storeSlug, currency, open: false })
      // Issue 2: they just opened a shop, so that is the experience they are in now.
      await saveExperience('owner', true)
      navigate('/admin/dashboard')
    } catch (err) {
      setRegistering(false)
      setError(authErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  // Already signed in with a store, or a platform admin (Prompt 9): straight to their home instead of
  // the sign-up form. A signed-in shopper with no store may still open one here.
  if (!isLoading && isAuthenticated && !registering && (stores.length > 0 || user?.platformAdmin)) {
    return <Navigate to={homePath(user, stores, activeStore)} replace />
  }

  return (
    <AuthShell>
        <div>
          <h1 className={AUTH_TITLE}>Create your store</h1>
          <p className="text-sm text-text-secondary mt-2">
            Free to start; your store and account are created together.
          </p>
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
            minLength={8}
            maxLength={72}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
          <Input
            id="storeName"
            label="Store name"
            required
            value={storeName}
            onChange={(e) => handleStoreNameChange(e.target.value)}
            autoComplete="organization"
          />
          <div className="flex flex-col gap-1.5">
            <Input
              id="storeSlug"
              label="Store URL"
              required
              pattern="[a-z0-9\-]{3,50}"
              title="3-50 lowercase letters, digits, or hyphens"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby="storeSlug-help storeSlug-link storeSlug-status"
              value={storeSlug}
              onChange={(e) => {
                setSlugTouched(true)
                setStoreSlug(cleanSlugInput(e.target.value))
              }}
            />
            <span id="storeSlug-help" className="text-xs text-text-secondary">
              This becomes your store's web address. Letters, numbers and dashes only.
            </span>
            <span id="storeSlug-link" className="break-all text-xs text-text-secondary" aria-label="Your store link">
              {storeLink(window.location.origin, storeSlug || 'your-store')}
            </span>
            <span id="storeSlug-status" role="status" aria-live="polite" className={`text-xs font-semibold ${slugState === 'idle' ? '' : SLUG_MESSAGES[slugState].className}`}>
              {slugState === 'idle' ? '' : SLUG_MESSAGES[slugState].text}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="currency" className="text-sm font-medium text-text">
              Currency your prices are in
            </label>
            <select
              id="currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className={`h-11 border-border-input ${FIELD}`}
            >
              {STORE_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
            <span className="text-xs text-text-secondary">You can change it in Settings until your first sale.</span>
          </div>

          {error && <p role="alert" className="text-sm text-danger">{error}</p>}

          <Button type="submit" disabled={submitting || slugState === 'taken'}>
            {submitting ? 'Creating your store…' : 'Create store'}
          </Button>
          <p className="text-xs text-text-secondary">
            By creating a store you agree to the{' '}
            <Link to="/terms" className="font-semibold text-text underline underline-offset-2">Terms of Service</Link> and the{' '}
            <Link to="/privacy" className="font-semibold text-text underline underline-offset-2">Privacy Policy</Link>.
          </p>
        </form>

        {/* Only for someone signed out: log in would send a signed-in shopper straight back to the shops. */}
        {!isAuthenticated && (
          <p className="text-sm text-text-secondary text-center">
            Already have an account?{' '}
            <Link to="/login" className={AUTH_LINK}>
              Log in
            </Link>
          </p>
        )}
    </AuthShell>
  )
}
