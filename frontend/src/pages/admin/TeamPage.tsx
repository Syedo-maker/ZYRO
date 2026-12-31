import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { UpgradeNotice } from '../../components/billing/UpgradeNotice'
import { Panel } from '../../components/page/PageHeader'
import { SaveBar } from '../../components/page/SaveBar'
import { Alert } from '../../components/ui/Alert'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FIELD, Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { upgradeHintOf } from '../../lib/billingApi'
import { errorMessage } from '../../lib/ordersApi'
import { posApi } from '../../lib/posApi'
import { staffApi, type Role, type StaffInvite, type StaffMember } from '../../lib/staffApi'
import { OwnerOnly } from './OwnerOnly'

// What each role may do. The server decides (backend lib/staffRoles.ts); this only says it.
const ROLES: Record<Role, { label: string; note: string }> = {
  cashier: { label: 'Cashier', note: 'Sells at the register and runs their own shift.' },
  manager: { label: 'Manager', note: 'Also refunds, discounts, orders, products, stock and reports. Not billing, team or settings.' },
}
const NAMES = Object.keys(ROLES) as Role[]
const SELECT = `h-11 border-border-input ${FIELD}`

function Team({ storeId }: { storeId: string }) {
  const toast = useToast()
  const [staff, setStaff] = useState<StaffMember[] | null>(null)
  const [invites, setInvites] = useState<StaffInvite[]>([])
  const [saved, setSaved] = useState('')
  const [limit, setLimit] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('cashier')
  const [removing, setRemoving] = useState<StaffMember | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [limitError, setLimitError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [list, open] = await Promise.all([staffApi.list(storeId), staffApi.invites(storeId)])
    setStaff(list)
    setInvites(open)
  }, [storeId])

  useEffect(() => {
    load().catch(setError)
    posApi.session(storeId).then((s) => {
      const percent = String(s.settings.maxCashierDiscountPercent)
      setSaved(percent)
      setLimit(percent)
    }, setError)
  }, [load, storeId])

  /** Does one thing, reads the team again and says it is done. */
  async function run(name: string, action: () => Promise<unknown>, done: string): Promise<boolean> {
    setBusy(name)
    setError(null)
    try {
      await action()
      await load()
      toast.success(done)
      return true
    } catch (e) {
      setError(e)
      return false
    } finally {
      setBusy(null)
    }
  }

  async function invite(e: FormEvent) {
    e.preventDefault()
    const to = email.trim()
    if (await run('invite', () => staffApi.invite(storeId, to, role), `Invitation sent to ${to}`)) setEmail('')
  }

  async function saveLimit(e: FormEvent) {
    e.preventDefault()
    setBusy('limit')
    setLimitError(null)
    try {
      const percent = String((await posApi.updateSettings(storeId, Number(limit))).maxCashierDiscountPercent)
      setSaved(percent)
      setLimit(percent)
      toast.success(`Cashiers can now give up to ${percent}% off`)
    } catch (err) {
      setLimitError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  if (!staff) return error ? <Alert>{errorMessage(error)}</Alert> : <Spinner label="Loading team" />

  return (
    <>
      {error != null && (upgradeHintOf(error) ? <UpgradeNotice error={error} /> : <Alert>{errorMessage(error)}</Alert>)}

      <Panel title="Team">
        {staff.length + invites.length > 0 && (
          <ul className="-mt-2 mb-5 divide-y divide-border border-b border-border">
            {staff.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <span className="min-w-0 flex-1 basis-56 truncate text-sm font-medium">{m.email}</span>
                <select
                  aria-label={`Role for ${m.email}`}
                  value={m.role}
                  disabled={busy !== null}
                  onChange={(e) => {
                    const next = e.target.value as Role
                    void run(m.id, () => staffApi.setRole(storeId, m.id, next), `${m.email} is now a ${next}`)
                  }}
                  className={SELECT}
                >
                  {m.role === 'custom' && <option value="custom" disabled>Custom</option>}
                  {NAMES.map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
                </select>
                <button type="button" onClick={() => setRemoving(m)} className={rowActionStyles('danger')} aria-label={`Remove ${m.email}`}>Remove</button>
              </li>
            ))}
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <span className="min-w-0 flex-1 basis-56">
                  <span className="block truncate text-sm font-medium">{i.email}</span>
                  <span className="text-sm text-text-secondary">{i.expired ? 'Invitation expired' : `Invited as a ${i.role}`}</span>
                </span>
                <button type="button" disabled={busy !== null} onClick={() => void run(i.id, () => staffApi.invite(storeId, i.email, i.role), `Invitation sent to ${i.email}`)} className={rowActionStyles()} aria-label={`Send the invitation to ${i.email} again`}>Send again</button>
                <button type="button" disabled={busy !== null} onClick={() => void run(i.id, () => staffApi.cancelInvite(storeId, i.id), 'Invitation cancelled')} className={rowActionStyles('danger')} aria-label={`Cancel the invitation to ${i.email}`}>Cancel</button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={(e) => void invite(e)} className="flex flex-col gap-3">
          <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto]">
            <Input id="staff-email" label="Email" type="email" required maxLength={254} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="staff-role" className="text-sm font-medium">Role</label>
              <select id="staff-role" value={role} onChange={(e) => setRole(e.target.value as Role)} className={`w-full ${SELECT}`}>
                {NAMES.map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
              </select>
            </div>
            <Button type="submit" loading={busy === 'invite'}>Send invitation</Button>
          </div>
          <p className="text-sm text-text-secondary">{ROLES[role].note}</p>
        </form>
      </Panel>

      <form onSubmit={(e) => void saveLimit(e)} className="flex flex-col gap-5">
        <Panel title="Cashier discount limit">
          <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
            <div className="w-32">
              <Input id="limit" label="Percent" type="number" inputMode="decimal" min="0" max="100" step="0.5" required value={limit} onChange={(e) => setLimit(e.target.value)} />
            </div>
            <p className="pb-3 text-sm text-text-secondary">You and managers have no limit.</p>
          </div>
        </Panel>
        <SaveBar changed={limit !== saved} busy={busy === 'limit'} error={limitError} onDiscard={() => setLimit(saved)} />
      </form>

      <Dialog open={removing !== null} onClose={() => setRemoving(null)} title="Remove from the team?">
        <p className="text-text-secondary">{removing?.email} loses access to your shop straight away. Their past sales stay.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setRemoving(null)}>Keep</Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              const m = removing!
              setRemoving(null)
              void run(m.id, () => staffApi.remove(storeId, m.id), `${m.email} was removed`)
            }}
          >
            Remove
          </Button>
        </div>
      </Dialog>
    </>
  )
}

/** The people who work in the shop, who is still invited, and how much a cashier may take off a sale. */
export function TeamPage() {
  return <OwnerOnly title="Team and register">{(shop) => <Team key={shop.id} storeId={shop.id} />}</OwnerOnly>
}
