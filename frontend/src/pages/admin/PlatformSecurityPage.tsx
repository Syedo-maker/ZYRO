import { useEffect, useState, type FormEvent } from 'react'
import QRCode from 'qrcode'
import { useAuth } from '../../context/AuthContext'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { formatDateTime } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { ACTION_LABELS, adminSecurityApi, cleanAppCode, type SecurityEvent, type TwoFactorStatus } from '../../lib/adminSecurityApi'

/** The 10 codes, shown once: copy, download, and say they are saved. */
function RecoveryCodes({ codes, onSaved }: { codes: string[]; onSaved: () => void }) {
  const [saved, setSaved] = useState(false)
  const text = `ZYRO platform admin recovery codes (each works once)\n\n${codes.join('\n')}\n`
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'zyro-recovery-codes.txt'
    document.body.append(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="info">Save these recovery codes somewhere safe, away from your phone (a password manager is ideal). Each one signs you in once if you lose your phone. They are shown only now.</Alert>
      <ul aria-label="Recovery codes" className="grid grid-cols-2 gap-2 rounded-2xl border border-border bg-bg p-4 font-mono text-sm sm:grid-cols-5">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="secondary" onClick={() => void navigator.clipboard?.writeText(text)}>
          Copy
        </Button>
        <Button type="button" variant="secondary" onClick={download}>
          Download as a text file
        </Button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="h-4 w-4" />I have saved my recovery codes
      </label>
      <div>
        <Button type="button" disabled={!saved} onClick={onSaved}>
          Done
        </Button>
      </div>
    </div>
  )
}

/** Turning two-step login on: scan the QR code (or type the key), then confirm with the first code. */
function Setup({ onDone }: { onDone: (codes: string[]) => void }) {
  const [secret, setSecret] = useState<{ secret: string; otpauthUri: string } | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function start() {
    setError(null)
    setBusy(true)
    try {
      const s = await adminSecurityApi.setup()
      setSecret(s)
      setQr(await QRCode.toDataURL(s.otpauthUri, { margin: 1, width: 208 }))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function confirm(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      onDone((await adminSecurityApi.enable(cleanAppCode(code))).recoveryCodes)
    } catch (err) {
      setError(errorMessage(err))
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  if (!secret) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-text-secondary">After your password, you will also type a 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password or similar). Someone who learns your password still cannot get in.</p>
        {error && <Alert>{error}</Alert>}
        <div>
          <Button type="button" onClick={() => void start()} loading={busy}>
            Turn on two-step login
          </Button>
        </div>
      </div>
    )
  }
  return (
    <form onSubmit={confirm} className="flex flex-col gap-4">
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-text-secondary">
        <li>Open your authenticator app and add an account.</li>
        <li>Scan this QR code, or type the key below.</li>
        <li>Type the 6-digit code the app shows.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-6">
        {qr && <img src={qr} width={208} height={208} alt="QR code to add ZYRO to your authenticator app" className="rounded-xl bg-white p-2" />}
        <div className="min-w-0">
          <p className="text-xs font-semibold text-text-secondary">Key, to type by hand</p>
          <p data-testid="two-factor-key" className="break-all font-mono text-sm">{secret.secret.match(/.{1,4}/g)?.join(' ')}</p>
        </div>
      </div>
      <div className="max-w-xs">
        <Input id="enable-code" label="Code from the app" required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={7} value={code} onChange={(e) => setCode(cleanAppCode(e.target.value))} />
      </div>
      {error && <Alert>{error}</Alert>}
      <div>
        <Button type="submit" loading={busy}>
          Confirm and turn on
        </Button>
      </div>
    </form>
  )
}

function Renew({ onCodes }: { onCodes: (codes: string[]) => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      onCodes((await adminSecurityApi.renewRecoveryCodes(cleanAppCode(code))).recoveryCodes)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
      setCode('')
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <div className="w-40">
        <Input id="renew-code" label="Code from the app" required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={7} value={code} onChange={(e) => setCode(cleanAppCode(e.target.value))} />
      </div>
      <Button type="submit" variant="secondary" loading={busy}>
        Make new recovery codes
      </Button>
      {error && <div className="w-full"><Alert>{error}</Alert></div>}
    </form>
  )
}

/** One entry of the security log, in words. */
function describe(e: SecurityEvent): string {
  const d = e.details ?? {}
  const extra: string[] = []
  if (d.reason === 'password') extra.push('wrong password')
  if (d.reason === 'code') extra.push(d.during === 'password_reset' ? 'wrong code during a password reset' : 'wrong code')
  if (d.with === 'recovery_code') extra.push('with a recovery code')
  if (d.twoFactor === false) extra.push('without two-step login')
  if (typeof d.codesLeft === 'number') extra.push(`${d.codesLeft} recovery codes left`)
  if (d.emailSetUp === false) extra.push('email is not set up, nothing was sent')
  return [ACTION_LABELS[e.action] ?? e.action, ...extra].join(', ')
}

/**
 * Platform, Security (2026-12): two-step login for the signed-in platform admin, and the security log.
 * Platform admins only; the server checks that on every request.
 */
export function PlatformSecurityPage() {
  const { user } = useAuth()
  const [status, setStatus] = useState<TwoFactorStatus | null>(null)
  const [events, setEvents] = useState<SecurityEvent[] | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (!user?.platformAdmin) return
    let cancelled = false
    Promise.all([adminSecurityApi.status(), adminSecurityApi.events()]).then(
      ([s, e]) => {
        if (cancelled) return
        setStatus(s)
        setEvents(e.data)
      },
      (err) => !cancelled && setError(errorMessage(err))
    )
    return () => {
      cancelled = true
    }
  }, [user?.platformAdmin, reload])

  if (!user?.platformAdmin) return <Alert tone="info">Platform administrators only.</Alert>
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Security</h1>
        <p className="mt-1 text-sm text-text-secondary">Two-step login for this platform admin account, and every admin sign-in and change.</p>
      </div>
      {error && <Alert>{error}</Alert>}

      <section aria-labelledby="two-step" className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
        <h2 id="two-step" className="font-display text-lg font-bold">Two-step login</h2>
        {!status ? (
          <Spinner label="Loading" />
        ) : codes ? (
          <RecoveryCodes
            codes={codes}
            onSaved={() => {
              setCodes(null)
              setReload((n) => n + 1)
            }}
          />
        ) : status.enabled ? (
          <>
            <Alert tone="success">
              On since {status.enabledAt ? formatDateTime(status.enabledAt) : 'setup'}. {status.recoveryCodesLeft} of 10 recovery codes left.
            </Alert>
            <p className="text-sm text-text-secondary">Lost your phone or used most of your codes? Make new recovery codes (the old ones stop working). To move to a new phone, see the platform admin guide.</p>
            <Renew onCodes={setCodes} />
          </>
        ) : !status.available ? (
          <Alert tone="info">Two-step login is not set up on this server yet: it needs the TWO_FACTOR_KEY setting (see the platform admin guide).</Alert>
        ) : (
          <Setup onDone={setCodes} />
        )}
      </section>

      <section aria-labelledby="log" className="flex flex-col gap-3">
        <h2 id="log" className="font-display text-lg font-bold">Security log</h2>
        <p className="text-sm text-text-secondary">Newest first. Only the start of each address is kept. Something you do not recognise? Change your password at once (it signs out every session).</p>
        {!events ? (
          <Spinner label="Loading the security log" />
        ) : events.length === 0 ? (
          <p className="text-sm text-text-secondary">Nothing yet.</p>
        ) : (
          <ul aria-label="Security log" className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface">
            {events.map((e) => (
              <li key={e.id} className="flex flex-col gap-0.5 px-4 py-3 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <span className="font-medium">{describe(e)}</span>
                <span className="text-xs text-text-muted">
                  {formatDateTime(e.createdAt)}
                  {e.ipPrefix ? ` · ${e.ipPrefix}` : ''}
                  {e.userAgent ? ` · ${e.userAgent.slice(0, 60)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
