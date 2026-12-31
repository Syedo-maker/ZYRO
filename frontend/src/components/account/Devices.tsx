import { useCallback, useEffect, useState } from 'react'
import { deviceName } from '../../lib/device'
import { formatDateTime } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { devicesApi, type LoggedInDevice } from '../../lib/securityApi'
import { Panel } from '../page/PageHeader'
import { Alert } from '../ui/Alert'
import { rowActionStyles } from '../ui/Button'
import { useToast } from '../ui/useToast'

const SHOWN = 5

/** Where this account is logged in. */
export function Devices() {
  const toast = useToast()
  const [devices, setDevices] = useState<LoggedInDevice[]>([])
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => devicesApi.list().then(setDevices, (e) => setError(errorMessage(e, 'Could not load your devices.'))), [])
  useEffect(() => {
    void load()
  }, [load])

  async function logOut(work: () => Promise<void>, said: string) {
    setBusy(true)
    setError(null)
    try {
      await work()
      toast.success(said)
      await load()
    } catch (e) {
      setError(errorMessage(e, 'Could not log it out.'))
    } finally {
      setBusy(false)
    }
  }

  const others = devices.filter((d) => !d.current).length
  return (
    <Panel
      title="Your devices"
      action={others > 1 && <button type="button" disabled={busy} className={rowActionStyles()} onClick={() => void logOut(devicesApi.logOutOthers, 'Your other devices are logged out')}>Log out the others</button>}
    >
      {error && <Alert>{error}</Alert>}
      <ul className="flex flex-col divide-y divide-border">
        {devices.slice(0, all ? undefined : SHOWN).map((d) => {
          const name = deviceName(d.userAgent) ?? 'Unknown device'
          return (
            <li key={d.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="font-medium">{name}</p>
                <p className="text-sm text-text-secondary">{d.current ? 'This device' : `Last used ${formatDateTime(d.lastUsedAt)}`}</p>
              </div>
              {!d.current && <button type="button" disabled={busy} aria-label={`Log out ${name}`} className={rowActionStyles()} onClick={() => void logOut(() => devicesApi.logOut(d.id), `${name} is logged out`)}>Log out</button>}
            </li>
          )
        })}
      </ul>
      {!all && devices.length > SHOWN && <button type="button" className={rowActionStyles()} onClick={() => setAll(true)}>Show {devices.length - SHOWN} more</button>}
    </Panel>
  )
}
