import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Spinner } from '../../components/ui/Spinner'
import { useAuth } from '../../context/AuthContext'
import { ACTION_LABELS, adminSecurityApi, type SecurityEvent } from '../../lib/adminSecurityApi'
import { deviceName } from '../../lib/device'
import { formatDateTime } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { twoFactorApi } from '../../lib/securityApi'

/** One entry of the security log, in words. */
function describe(e: SecurityEvent): string {
  const d = e.details ?? {}
  const extra: string[] = []
  if (typeof d.shop === 'string') extra.push(d.shop)
  if (typeof d.plan === 'string') extra.push(d.months ? `${d.plan} for ${d.months} ${d.months === 1 ? 'month' : 'months'}` : d.plan)
  if (typeof d.shop === 'string' && d.reason) extra.push(String(d.reason))
  if (d.reason === 'password') extra.push('wrong password')
  if (d.reason === 'code') extra.push(d.during === 'password_reset' ? 'wrong code during a password reset' : 'wrong code')
  if (d.with === 'recovery_code') extra.push('with a recovery code')
  if (d.twoFactor === false) extra.push('without two-step login')
  if (typeof d.codesLeft === 'number') extra.push(`${d.codesLeft} recovery codes left`)
  if (d.emailSetUp === false) extra.push('email is not set up, nothing was sent')
  return [ACTION_LABELS[e.action] ?? e.action, ...extra].join(', ')
}

/** Platform, Security: every platform admin log-in and change. Platform admins only; the server checks it each time. */
export function PlatformSecurityPage() {
  const { user } = useAuth()
  const [twoStep, setTwoStep] = useState(true)
  const [events, setEvents] = useState<SecurityEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user?.platformAdmin) return
    let cancelled = false
    Promise.all([twoFactorApi.status(), adminSecurityApi.events()]).then(
      ([s, e]) => {
        if (cancelled) return
        setTwoStep(s.enabled)
        setEvents(e.data)
      },
      (err) => !cancelled && setError(errorMessage(err))
    )
    return () => {
      cancelled = true
    }
  }, [user?.platformAdmin])

  if (!user?.platformAdmin) return <Alert tone="info">Platform administrators only.</Alert>
  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <PageHeader title="Security" />
      {error && <Alert>{error}</Alert>}
      {!twoStep && (
        <Alert tone="info">
          Two-step login is off. <Link to="/admin/account" className="font-semibold underline underline-offset-4">Turn it on in Your account</Link>
        </Alert>
      )}
      {!events ? (
        !error && <Spinner label="Loading the security log" />
      ) : events.length === 0 ? (
        <p className="text-sm text-text-secondary">Nothing yet.</p>
      ) : (
        <ul aria-label="Security log" className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface">
          {events.map((e) => (
            <li key={e.id} className="flex flex-col gap-0.5 px-4 py-3 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <span className="font-medium">{describe(e)}</span>
              <span className="text-xs text-text-muted">{[formatDateTime(e.createdAt), e.ipPrefix, deviceName(e.userAgent) ?? e.userAgent?.slice(0, 60)].filter(Boolean).join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
