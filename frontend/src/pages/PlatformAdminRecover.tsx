import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { Alert } from '../components/ui/Alert'
import { Spinner } from '../components/ui/Spinner'
import { AuthShell, AUTH_LINK, AUTH_TITLE } from '../components/ui/AuthShell'
import { apiFetch, authErrorMessage } from '../lib/apiClient'
import { adminSecurityApi } from '../lib/adminSecurityApi'
import { usePageMeta } from '../lib/pageMeta'
import { useAuth } from '../context/AuthContext'

/**
 * Getting back into the platform admin account (2026-12). By email when the site can send email (the
 * link then also needs the two-step code), and an honest note when it cannot. The terminal ways are in
 * the platform admin guide. The answer to "send me a link" is the same whether or not the email is an
 * admin, or registered at all.
 */
export function PlatformAdminRecoverPage() {
  usePageMeta({ title: 'Platform admin account recovery | ZYRO', description: 'Get back into the ZYRO platform admin account.' })
  const { user } = useAuth()
  const [emailSetUp, setEmailSetUp] = useState<boolean | null>(null)
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    adminSecurityApi.site().then(
      (s) => setEmailSetUp(s.emailSetUp),
      () => setEmailSetUp(false)
    )
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const res = await apiFetch<{ message: string }>('/auth/forgot-password', { method: 'POST', body: { email } })
      setSent(res.message)
    } catch (err) {
      setError(authErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell>
      <div>
        <h1 className={AUTH_TITLE}>Platform admin recovery</h1>
        <p className="mt-2 text-sm text-text-secondary">For the account that runs the platform. Shop owners and shoppers use the usual Forgot password link.</p>
      </div>

      <section aria-labelledby="forgot" className="flex flex-col gap-3">
        <h2 id="forgot" className="font-display text-base font-bold">I forgot my password</h2>
        {emailSetUp === null ? (
          <Spinner label="Checking whether this site can send email" />
        ) : !emailSetUp ? (
          <Alert tone="info">
            Email is not set up on this site yet, so no reset link can be sent. Use the terminal reset in the platform admin guide (Way 2:{' '}
            <code className="font-mono text-xs">npm run admin -- reset-password</code>).
          </Alert>
        ) : sent ? (
          <Alert tone="success">{sent} With two-step login on, you will also need a code from your app or a recovery code.</Alert>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <Input id="email" type="email" label="Platform admin email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Button type="submit" loading={submitting}>
              Send me a reset link
            </Button>
          </form>
        )}
      </section>

      <section aria-labelledby="phone" className="flex flex-col gap-2 text-sm text-text-secondary">
        <h2 id="phone" className="font-display text-base font-bold text-text">I lost my phone</h2>
        <p>Log in with your password, then choose "Use a recovery code" and type one of the codes you saved. Each works once.</p>
        <p>
          No recovery codes left? Turn two-step login off from your own terminal (<code className="font-mono text-xs">npm run admin -- disable-2fa</code>), log in, and set it up
          again on the new phone.
        </p>
      </section>

      <section aria-labelledby="someone" className="flex flex-col gap-2 text-sm text-text-secondary">
        <h2 id="someone" className="font-display text-base font-bold text-text">I think someone else got in</h2>
        <p>Change the password at once (by email or the terminal): that signs out every session. Then check Platform, Security for sign-ins that were not yours, make new recovery codes, and follow the platform admin guide for the keys to change.</p>
      </section>

      {!user && (
        <p className="text-center text-sm text-text-secondary">
          <Link to="/login" className={AUTH_LINK}>
            Log in
          </Link>
        </p>
      )}
    </AuthShell>
  )
}
