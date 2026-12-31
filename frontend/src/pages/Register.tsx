import { useState, type FormEvent } from 'react'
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
import { ShopLinkField } from '../components/shop/ShopLinkField'
import { useSlugCheck } from '../lib/useSlugCheck'
import { isValidSlug, slugify, storeLink } from '../lib/storeSlug'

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
  // The link and the currency are filled in already; the fields open on request, or when the link needs one.
  const [details, setDetails] = useState(false)
  const [currency, setCurrency] = useState<string>(DEFAULT_STORE_CURRENCY)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function handleStoreNameChange(value: string) {
    setStoreName(value)
    if (!slugTouched) setStoreSlug(slugify(value))
  }

  const slugState = useSlugCheck(storeSlug, () => setDetails(true))

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    // A name with no letters for a link (Urdu script, say): the owner picks the link.
    if (!isValidSlug(storeSlug)) return setDetails(true)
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
          <h1 className={AUTH_TITLE}>Create your shop</h1>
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
            label="Shop name"
            required
            value={storeName}
            onChange={(e) => handleStoreNameChange(e.target.value)}
            onBlur={() => storeName.trim() !== '' && !isValidSlug(storeSlug) && setDetails(true)}
            autoComplete="organization"
          />
          {details ? (
            <>
              <ShopLinkField
                value={storeSlug}
                state={slugState}
                onChange={(slug) => {
                  setSlugTouched(true)
                  setStoreSlug(slug)
                }}
              />
              <div className="flex flex-col gap-1.5">
                <label htmlFor="currency" className="text-sm font-medium text-text">
                  Currency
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
            </>
          ) : (
            storeSlug && (
              <p className="-mt-2 text-sm text-text-secondary">
                <span className="break-all text-text">{storeLink(window.location.host, storeSlug)}</span>, prices in {currency}.{' '}
                <button type="button" onClick={() => setDetails(true)} className="font-semibold text-text underline underline-offset-2">
                  Change
                </button>
              </p>
            )
          )}

          {error && <p role="alert" className="text-sm text-danger">{error}</p>}

          <Button type="submit" disabled={submitting || slugState === 'taken'}>
            {submitting ? 'Creating your shop…' : 'Create shop'}
          </Button>
          <p className="text-xs text-text-secondary">
            By creating a shop you agree to the{' '}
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
