import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, buttonStyles } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { Alert } from '../components/ui/Alert'
import { AuthShell, AUTH_LINK, AUTH_TITLE } from '../components/ui/AuthShell'
import { ApiError, apiFetch, authErrorMessage } from '../lib/apiClient'
import { adminSecurityApi, cleanAppCode } from '../lib/adminSecurityApi'

/**
 * Choosing a new password from the emailed link (B1): `?token=` from the link, and `?store=` when the
 * shopper asked from a store's sign-in page. The same password rules as signing up (8 characters at
 * least); the server checks them again and decides whether the link is still good.
 *
 * A platform admin's link (2026-12) also asks for the stronger admin password (14 characters at least)
 * and, with two-step login on, a code from the app or a recovery code. Everyone else sees no change.
 */
export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const storeId = params.get('store')
  const loginPath = storeId && /^[a-z0-9]{10,40}$/.test(storeId) ? `/store/${storeId}/account/login` : '/login'
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [needs, setNeeds] = useState({ secondFactor: false, adminPasswordRule: false })
  const [useRecovery, setUseRecovery] = useState(false)
  const [code, setCode] = useState('')
  const admin = needs.adminPasswordRule
  const minLength = admin ? 14 : 8

  useEffect(() => {
    if (!token) return
    let cancelled = false
    adminSecurityApi.resetRequirements(token).then(
      (r) => !cancelled && setNeeds(r),
      () => undefined
    )
    return () => {
      cancelled = true
    }
  }, [token])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (password !== confirm) {
      setError('The two passwords do not match.')
      return
    }
    setSubmitting(true)
    try {
      const factor = needs.secondFactor ? (useRecovery ? { recoveryCode: code.trim() } : { code: cleanAppCode(code) }) : {}
      const res = await apiFetch<{ message: string }>('/auth/reset-password', { method: 'POST', body: { token, password, ...factor } })
      setDone(res.message)
    } catch (err) {
      // A bad link has its own sentence from the server; any other refusal here is the password rules.
      if (err instanceof ApiError && err.status === 400) {
        // A platform admin is told exactly what to fix (the admin rule, the code); others see the usual sentence.
        setError(err.detail && (admin || /invalid or has expired/.test(err.detail)) ? err.detail : 'Choose a password of 8 to 72 characters.')
      } else setError(authErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell>
      <div>
        <h1 className={AUTH_TITLE}>Choose a new password</h1>
        <p className="mt-2 text-sm text-text-secondary">
          {admin
            ? 'Platform admin account: at least 14 characters, not a well-known password or the password of the sample shops, nothing from your email. Every device signed in will be signed out.'
            : 'At least 8 characters. Every device signed in to your account will be signed out.'}
        </p>
      </div>

      {done ? (
        <>
          <Alert tone="success">{done}</Alert>
          <Link to={loginPath} className={buttonStyles({ className: 'w-full' })}>
            Log in
          </Link>
        </>
      ) : !token ? (
        <Alert>This page needs the link from the reset email. Ask for a new one if it is lost.</Alert>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Input id="password" type="password" label="New password" required minLength={minLength} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          <Input id="confirm" type="password" label="Type it again" required minLength={minLength} maxLength={72} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
          {needs.secondFactor && (
            <div className="flex flex-col gap-1.5">
              {useRecovery ? (
                <Input id="recoveryCode" label="A recovery code" required autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCDE-FGHJK" />
              ) : (
                <Input id="code" label="Code from your authenticator app" required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={7} value={code} onChange={(e) => setCode(cleanAppCode(e.target.value))} />
              )}
              <button
                type="button"
                onClick={() => {
                  setUseRecovery((v) => !v)
                  setCode('')
                }}
                className="self-start text-xs font-semibold text-text-secondary underline underline-offset-4 hover:text-text"
              >
                {useRecovery ? 'Use a code from my app instead' : 'Lost your phone? Use a recovery code'}
              </button>
              <p className="text-xs text-text-muted">Two-step login is on for this account, so a reset link alone is not enough.</p>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" loading={submitting}>
            {submitting ? 'Saving…' : 'Save new password'}
          </Button>
        </form>
      )}

      {!done && (
        <p className="text-center text-sm text-text-secondary">
          Link not working?{' '}
          <Link to={storeId ? `/forgot-password?store=${encodeURIComponent(storeId)}` : '/forgot-password'} className={AUTH_LINK}>
            Ask for a new one
          </Link>
        </p>
      )}
    </AuthShell>
  )
}
