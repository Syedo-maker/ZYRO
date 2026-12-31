import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { Alert } from '../../components/ui/Alert'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { PageHeader } from '../../components/page/PageHeader'
import { Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { apiFetch } from '../../lib/apiClient'
import { errorMessage } from '../../lib/ordersApi'
import { posApi } from '../../lib/posApi'
import { upgradeHintOf } from '../../lib/billingApi'
import { UpgradeNotice } from '../../components/billing/UpgradeNotice'

type Role = 'cashier' | 'manager'

interface StaffMember {
  id: string
  userId: string
  email: string
  /** "custom": permissions given through the API that match neither role. */
  role: Role | 'custom'
  permissions: string[]
}

// What each role may do. The server decides the permissions a role carries (backend
// lib/staffRoles.ts); this only describes them. Billing, the team, plans and AI packs, and the
// store's settings stay with the owner whatever the role.
const ROLES: Record<Role, { label: string; description: string }> = {
  cashier: {
    label: 'Cashier',
    description: 'Rings up sales, holds and resumes carts, opens and closes their own shift. Discounts are limited to the percentage below.',
  },
  manager: {
    label: 'Manager',
    description:
      'Everything a cashier does, plus returns and refunds, any discount, the daily summary and orders, and the catalogue: products, stock, categories and the AI writing tools (which use your store\'s AI allowance).',
  },
}

/** The owner's page for the people who work the register, and the discount limit they work under. */
export function TeamPage() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const isOwner = activeStore?.role === 'owner'

  const [staff, setStaff] = useState<StaffMember[] | null>(null)
  const [limit, setLimit] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [limitError, setLimitError] = useState<unknown>(null)
  const [message, setMessage] = useState<string | null>(null)

  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'cashier' as Role })
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!storeId || !isOwner) return
    try {
      const [list, session] = await Promise.all([apiFetch<StaffMember[]>(`/stores/${storeId}/staff`), posApi.session(storeId)])
      setStaff(list)
      setLimit(String(session.settings.maxCashierDiscountPercent))
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [storeId, isOwner])

  useEffect(() => {
    void load()
  }, [load])

  if (!activeStore) return <p className="text-sm text-text-secondary">Create a store first.</p>
  if (!isOwner) return <Alert tone="info">Only the store owner can manage the team.</Alert>

  async function add(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLimitError(null)
    setMessage(null)
    setBusy(true)
    try {
      await apiFetch(`/stores/${storeId}/staff`, {
        method: 'POST',
        body: {
          email: form.email.trim(),
          ...(form.password ? { password: form.password, name: form.name.trim() || undefined } : {}),
          role: form.role,
        },
      })
      setMessage(`${form.email.trim()} was added as a ${ROLES[form.role].label.toLowerCase()}.`)
      setForm({ name: '', email: '', password: '', role: form.role })
      await load()
    } catch (err) {
      // A plan's staff limit gets an upgrade prompt rather than a bare error.
      if (upgradeHintOf(err)) setLimitError(err)
      else setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function changeRole(member: StaffMember, role: Role) {
    setError(null)
    setMessage(null)
    try {
      await apiFetch(`/stores/${storeId}/staff/${member.id}`, { method: 'PATCH', body: { role } })
      setMessage(`${member.email} is now a ${ROLES[role].label.toLowerCase()}. It applies from the next thing they do.`)
      await load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function remove(member: StaffMember) {
    setError(null)
    setMessage(null)
    try {
      await apiFetch(`/stores/${storeId}/staff/${member.id}`, { method: 'DELETE' })
      setMessage(`${member.email} no longer has access.`)
      await load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function saveLimit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setMessage(null)
    try {
      const saved = await posApi.updateSettings(storeId!, Number(limit))
      setLimit(String(saved.maxCashierDiscountPercent))
      setMessage(`Cashiers can now give up to ${saved.maxCashierDiscountPercent}% off.`)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageHeader title="Team and register" />

      {error && <Alert>{error}</Alert>}
      <UpgradeNotice error={limitError} />
      {message && <Alert tone="success">{message}</Alert>}

      <section aria-labelledby="staff-heading" className="bg-surface border border-border rounded-2xl">
        <h2 id="staff-heading" className="font-display text-base font-bold px-5 pt-5">
          Staff
        </h2>
        {!staff ? (
          <div className="p-5">
            <Spinner label="Loading team" />
          </div>
        ) : staff.length === 0 ? (
          <p className="p-5 text-sm text-text-secondary">No staff yet. Add your first cashier below.</p>
        ) : (
          <ul className="divide-y divide-border mt-2">
            {staff.map((m) => (
              <li key={m.id} className="px-5 py-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="truncate text-sm font-medium">{m.email}</div>
                </div>
                <label htmlFor={`role-${m.id}`} className="sr-only">
                  Role for {m.email}
                </label>
                <select
                  id={`role-${m.id}`}
                  value={m.role}
                  onChange={(e) => void changeRole(m, e.target.value as Role)}
                  className="h-9 rounded-control border border-border-input bg-surface px-3 text-sm outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30"
                >
                  {m.role === 'custom' && (
                    <option value="custom" disabled>
                      Custom permissions
                    </option>
                  )}
                  {(Object.keys(ROLES) as Role[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLES[r].label}
                    </option>
                  ))}
                </select>
                <button onClick={() => void remove(m)} className={rowActionStyles('danger')} aria-label={`Remove ${m.email}`}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={add} aria-labelledby="add-heading" className="bg-surface border border-border rounded-2xl p-5 flex flex-col gap-4">
        <h2 id="add-heading" className="font-display text-base font-bold">
          Add a cashier or manager
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Input id="staff-name" label="Name" maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input id="staff-email" label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <Input
          id="staff-password"
          label="Starting password (leave empty if they already have a ZYRO account)"
          type="password"
          minLength={8}
          autoComplete="new-password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        <fieldset className="grid sm:grid-cols-2 gap-3">
          <legend className="mb-2 text-sm font-medium">Role</legend>
          {(Object.keys(ROLES) as Role[]).map((r) => (
            <label
              key={r}
              className={`rounded-xl border p-4 cursor-pointer flex flex-col gap-1 ${form.role === r ? 'border-brand-ink bg-brand-soft' : 'border-border'}`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <input type="radio" name="role" className="h-6 w-6 accent-brand-ink" checked={form.role === r} onChange={() => setForm({ ...form, role: r })} />
                {ROLES[r].label}
              </span>
              <span className="text-xs text-text-secondary">{ROLES[r].description}</span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" disabled={busy}>
            {busy ? 'Adding...' : 'Add to team'}
          </Button>
          <p className="text-sm text-text-secondary">
            They sign in at{' '}
            <Link to="/pos" className="font-medium text-text underline underline-offset-4">
              /pos
            </Link>{' '}
            with this email and password.
          </p>
        </div>
      </form>

      <form onSubmit={saveLimit} aria-labelledby="limit-heading" className="bg-surface border border-border rounded-2xl p-5 flex flex-col gap-4">
        <h2 id="limit-heading" className="font-display text-base font-bold">
          Cashier discount limit
        </h2>
        <p className="text-sm text-text-secondary">
          The most a cashier can take off a sale without a manager, as a percentage of the sale. You and managers are not limited.
        </p>
        <div className="flex items-end gap-3">
          <div className="w-40">
            <Input id="limit" label="Percent" type="number" min="0" max="100" step="0.5" required value={limit} onChange={(e) => setLimit(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary">
            Save
          </Button>
        </div>
      </form>
    </div>
  )
}
