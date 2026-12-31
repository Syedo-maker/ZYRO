import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { ApiError, authErrorMessage } from '../../lib/apiClient'
import { secondFactorOf } from '../../lib/securityApi'
import type { User } from '../../types/api'
import type { MyStore } from '../../types/store'
import { AUTH_LINK, AUTH_TITLE } from '../ui/AuthShell'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'

export interface Challenge {
  challenge: string
  platformAdmin: boolean
}

/** After the password, where two-step login is on: the code. On every page that logs someone in. */
export function TwoFactorStep({ challenge, onDone, onRestart }: { challenge: Challenge; onDone: (session: { user: User; stores: MyStore[] }) => void; onRestart: () => void }) {
  const { completeTwoFactor } = useAuth()
  const [recovery, setRecovery] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Past five minutes the password is asked again, and no code can help.
  const [over, setOver] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      onDone(await completeTwoFactor(challenge.challenge, recovery ? { recoveryCode: code.trim() } : secondFactorOf(code)))
    } catch (err) {
      const message = err instanceof ApiError && err.detail ? err.detail : authErrorMessage(err)
      setError(message)
      setOver(/took too long|not valid/.test(message))
      setCode('')
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className={AUTH_TITLE}>Two-step login</h1>
        <p className="mt-2 text-sm text-text-secondary">{recovery ? 'Enter one of your recovery codes. Each works once.' : 'Enter the 6-digit code from your authenticator app.'}</p>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {recovery ? (
          <Input key="recovery" id="recoveryCode" label="Recovery code" required autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCDE-FGHJK" />
        ) : (
          <Input key="app" id="code" label="Code from your app" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))} />
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {over ? (
          <Button type="button" onClick={onRestart}>Enter your password again</Button>
        ) : (
          <Button type="submit" loading={busy}>Log in</Button>
        )}
      </form>
      <div className="flex flex-col items-center gap-2 text-sm text-text-secondary">
        <button type="button" className={AUTH_LINK} onClick={() => { setRecovery((v) => !v); setCode(''); setError(null) }}>
          {recovery ? 'Use a code from my app' : 'Lost your phone? Use a recovery code'}
        </button>
        {recovery && (
          <Link to={challenge.platformAdmin ? '/platform-admin/recover' : '/contact'} className="underline-offset-4 hover:text-text hover:underline">
            Lost your codes too?
          </Link>
        )}
      </div>
    </div>
  )
}
