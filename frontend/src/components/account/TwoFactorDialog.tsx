import { useState, type FormEvent } from 'react'
import QRCode from 'qrcode'
import { errorMessage } from '../../lib/ordersApi'
import { cleanAppCode } from '../../lib/twoFactorCode'
import { secondFactorOf, twoFactorApi, type TwoFactorStatus } from '../../lib/securityApi'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Input } from '../ui/Input'

type Step = 'password' | 'scan' | 'codes' | 'manage' | 'renew' | 'off'
const TITLES: Record<Step, string> = {
  password: 'Turn on two-step login',
  scan: 'Add ZYRO to your app',
  codes: 'Save your recovery codes',
  manage: 'Two-step login',
  renew: 'New recovery codes',
  off: 'Turn off two-step login',
}

function download(codes: string[]) {
  const url = URL.createObjectURL(new Blob([`ZYRO recovery codes (each works once)\n\n${codes.join('\n')}\n`], { type: 'text/plain' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'zyro-recovery-codes.txt'
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/** Turning two-step login on, new recovery codes, and turning it off: one dialog, one step at a time. */
export function TwoFactorDialog({ status, canTurnOff, onClose }: { status: TwoFactorStatus; canTurnOff: boolean; onClose: (changed: string | null) => void }) {
  const [step, setStep] = useState<Step>(status.enabled ? 'manage' : 'password')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [app, setApp] = useState<{ secret: string; qr: string } | null>(null)
  const [codes, setCodes] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const go = (next: Step) => {
    setStep(next)
    setCode('')
    setError(null)
  }
  const send = (work: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (err) {
      setError(errorMessage(err))
      setCode('')
    } finally {
      setBusy(false)
    }
  }
  const showCodes = (r: { recoveryCodes: string[] }) => {
    setCodes(r.recoveryCodes)
    go('codes')
  }

  const passwordBox = <Input id="two-step-password" label="Your password" type="password" required autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
  const codeBox = <Input id="two-step-code" label="Code from the app" required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={7} value={code} onChange={(e) => setCode(cleanAppCode(e.target.value))} />
  const end = (label: string, variant?: 'danger') => (
    <>
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end">
        <Button type="submit" variant={variant} loading={busy}>{label}</Button>
      </div>
    </>
  )

  return (
    <Dialog open title={TITLES[step]} onClose={() => onClose(step === 'codes' ? 'Two-step login is on' : null)}>
      {step === 'password' && (
        <form
          className="flex flex-col gap-4"
          onSubmit={send(async () => {
            const { secret, otpauthUri } = await twoFactorApi.setup(password)
            setApp({ secret, qr: await QRCode.toDataURL(otpauthUri, { margin: 1, width: 208 }) })
            go('scan')
          })}
        >
          <p className="text-sm text-text-secondary">After your password you will also type a code from an app on your phone, such as Google Authenticator. A stolen password is then not enough.</p>
          {passwordBox}
          {end('Continue')}
        </form>
      )}
      {step === 'scan' && app && (
        <form className="flex flex-col gap-4" onSubmit={send(async () => showCodes(await twoFactorApi.enable(code)))}>
          <p className="text-sm text-text-secondary">Scan this with your authenticator app, then type the code it shows.</p>
          <img src={app.qr} width={208} height={208} alt="QR code for your authenticator app" className="self-center rounded-xl bg-white p-2" />
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">Cannot scan it?</summary>
            <p data-testid="two-factor-key" className="mt-2 break-all font-mono">{app.secret.match(/.{1,4}/g)?.join(' ')}</p>
          </details>
          {codeBox}
          {end('Turn on')}
        </form>
      )}
      {step === 'codes' && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">Lost your phone? One of these logs you in, once. Keep them somewhere other than your phone. They are shown only now.</p>
          <ul aria-label="Recovery codes" className="grid grid-cols-2 gap-2 rounded-2xl border border-border bg-bg p-4 font-mono text-sm">
            {codes.map((c) => <li key={c}>{c}</li>)}
          </ul>
          <div className="flex flex-wrap justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => download(codes)}>Download</Button>
            <Button type="button" onClick={() => onClose('Two-step login is on')}>I saved them</Button>
          </div>
        </div>
      )}
      {step === 'manage' && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">{status.recoveryCodesLeft} of 10 recovery codes left.</p>
          <div className="flex flex-wrap justify-end gap-3">
            {canTurnOff && <Button type="button" variant="secondary" onClick={() => go('off')}>Turn off</Button>}
            <Button type="button" onClick={() => go('renew')}>New recovery codes</Button>
          </div>
        </div>
      )}
      {step === 'renew' && (
        <form className="flex flex-col gap-4" onSubmit={send(async () => showCodes(await twoFactorApi.renewRecoveryCodes(code)))}>
          <p className="text-sm text-text-secondary">Your old recovery codes stop working.</p>
          {codeBox}
          {end('Make new codes')}
        </form>
      )}
      {step === 'off' && (
        <form
          className="flex flex-col gap-4"
          onSubmit={send(async () => {
            await twoFactorApi.disable(password, secondFactorOf(code))
            onClose('Two-step login is off')
          })}
        >
          {passwordBox}
          <Input id="two-step-off-code" label="Code from the app, or a recovery code" required autoComplete="one-time-code" maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} />
          {end('Turn off', 'danger')}
        </form>
      )}
    </Dialog>
  )
}
