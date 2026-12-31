import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader, Panel } from '../../../components/page/PageHeader'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button, rowActionStyles } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { FIELD, Input } from '../../../components/ui/Input'
import { LoadError } from '../../../components/ui/RequestStates'
import { Spinner } from '../../../components/ui/Spinner'
import { useToast } from '../../../components/ui/useToast'
import { formatDate, formatDateTime, formatMoney } from '../../../lib/format'
import { errorMessage } from '../../../lib/ordersApi'
import { priceLabel } from '../../../lib/planPaymentsApi'
import { HELP_LABELS, platformApi, type PlatformShop } from '../../../lib/platformApi'
import { PlatformOnly } from './PlatformOnly'

const MISSING: Record<string, string> = { product: 'a product', payment: 'a way to be paid', email: 'a confirmed email' }
const PAYMENT_STATUS: Record<string, string> = { pending: 'Waiting for you', approved: 'Approved', rejected: 'Rejected', revoked: 'Ended' }
type Asking = 'plan' | 'pause' | 'two-step' | null

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 border-t border-border py-3 first:border-0 first:pt-0 last:pb-0">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-baseline gap-x-3 break-words font-medium">{children}</dd>
    </div>
  )
}

/** What is about to happen, and the button that does it. Fields go above the buttons. */
function Ask({ title, about, action, danger, onClose, run, children }: { title: string; about: string; action: string; danger?: boolean; onClose: () => void; run: (form: FormData) => Promise<void>; children?: ReactNode }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await run(new FormData(e.currentTarget))
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }
  return (
    <Dialog open title={title} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <p className="text-text-secondary">{about}</p>
        {children}
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={danger ? 'danger' : 'primary'} loading={busy}>{action}</Button>
        </div>
      </form>
    </Dialog>
  )
}

function Shop({ id }: { id: string }) {
  const toast = useToast()
  const [shop, setShop] = useState<PlatformShop | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState<Asking>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    () =>
      platformApi.shop(id).then(
        (s) => {
          setShop(s)
          setError(null)
        },
        (e) => setError(errorMessage(e, 'Could not load this shop.'))
      ),
    [id]
  )
  useEffect(() => {
    void load()
  }, [load])

  if (error) return <LoadError message={error} onRetry={() => void load()} />
  if (!shop) return <Spinner label="Loading the shop" />

  const done = async (message: string) => {
    setAsking(null)
    await load()
    toast.success(message)
  }
  const close = () => setAsking(null)
  async function unpause() {
    setBusy(true)
    try {
      await platformApi.unpause(id)
      await done('The pause has ended')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const { owner, plan, usage } = shop
  const uses = [
    ['Products', usage.products],
    ['Team', usage.staff],
    ['AI writing', usage.aiGenerations],
    ['AI answers', usage.aiChatMessages],
    ['Emails to customers', usage.marketingEmails],
  ] as const
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={shop.name} badge={shop.paused ? <Badge tone="danger">Paused</Badge> : shop.open ? <Badge tone="success">Open</Badge> : <Badge tone="neutral">Closed</Badge>}>
        {shop.paused ? (
          <Button loading={busy} onClick={() => void unpause()}>End the pause</Button>
        ) : (
          <Button variant="danger" onClick={() => setAsking('pause')}>Pause shop</Button>
        )}
      </PageHeader>

      {shop.paused && <Alert>Paused on {formatDate(shop.paused.at)}: {shop.paused.reason}</Alert>}
      {shop.deleteAt && <Alert>The owner asked to delete it. That happens on {formatDate(shop.deleteAt)}.</Alert>}
      {shop.help.length > 0 && <Alert tone="info">{shop.help.map((h) => HELP_LABELS[h]).join('. ')}.</Alert>}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Owner">
          <dl className="text-sm">
            {owner.name && <Row label="Name">{owner.name}</Row>}
            <Row label="Email">
              <a href={`mailto:${owner.email}`} className="break-all underline underline-offset-4 hover:no-underline">{owner.email}</a>
              {!owner.emailConfirmed && <Badge tone="warning">Not confirmed</Badge>}
            </Row>
            <Row label="Last here">{owner.lastSeenAt ? formatDateTime(owner.lastSeenAt) : 'Logged out everywhere'}</Row>
            <Row label="Two-step login">
              {owner.twoStep ? 'On' : 'Off'}
              {owner.twoStep && <button type="button" className={rowActionStyles('danger')} onClick={() => setAsking('two-step')}>Turn off</button>}
            </Row>
          </dl>
        </Panel>

        <Panel title="Shop">
          <dl className="text-sm">
            <Row label="Address"><a href={shop.url} target="_blank" rel="noreferrer" className="break-all underline underline-offset-4 hover:no-underline">{shop.url.replace(/^https?:\/\//, '')}</a></Row>
            {shop.domain && <Row label="Domain">{shop.domain.name}{!shop.domain.ready && <Badge tone="neutral">Not connected yet</Badge>}{shop.domain.failingSince && <Badge tone="warning">Not working since {formatDate(shop.domain.failingSince)}</Badge>}</Row>}
            {shop.missing.length > 0 && <Row label="Cannot open without">{shop.missing.map((m) => MISSING[m] ?? m).join(', ')}</Row>}
            <Row label="Orders this month"><span className="tabular-nums">{shop.orders.thisMonth.toLocaleString()} ({shop.orders.total.toLocaleString()} in all)</span></Row>
            <Row label="Made on">{formatDate(shop.createdAt)}</Row>
          </dl>
        </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Plan" action={!plan.paidWithStripe && <button type="button" className={rowActionStyles()} onClick={() => setAsking('plan')}>Change plan</button>}>
          <dl className="text-sm">
            <Row label={plan.name}>{plan.tier === 'FREE' ? 'Nothing to pay' : `${plan.paidWithStripe ? 'Renews' : 'Ends'} ${plan.paidUntil ? formatDate(plan.paidUntil) : ''}`}</Row>
            {uses.map(([label, u]) => (
              <Row key={label} label={label}><span className="tabular-nums">{u.used.toLocaleString()} of {u.limit.toLocaleString()}</span></Row>
            ))}
          </dl>
        </Panel>

        {shop.planPayments.length > 0 && (
          <Panel title="Plan payments">
            <ul role="list" className="-mx-5 -mb-5 border-t border-border text-sm">
              {shop.planPayments.map((p) => (
                <li key={p.id} className="border-b border-border last:border-0">
                  <Link to={`/admin/platform/plan-requests/${p.id}`} className="flex min-h-12 items-center justify-between gap-4 px-5 -outline-offset-2 hover:bg-subtle">
                    <span className="font-medium">{priceLabel(p.amountMinor, p.currency, formatMoney)}</span>
                    <span className="text-text-secondary">{PAYMENT_STATUS[p.status] ?? p.status}{p.submittedAt ? `, ${formatDate(p.submittedAt)}` : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        </div>
      </div>

      <Panel title="Activity">
        <ul role="list" aria-label="Activity" className="-mb-2 divide-y divide-border text-sm">
          {shop.activity.map((l) => (
            <li key={l.id} className="flex flex-col gap-x-6 gap-y-0.5 py-2.5 sm:flex-row sm:justify-between">
              <span className="min-w-0 break-words"><b className="font-semibold">{l.who}</b> {l.what}</span>
              <time dateTime={l.createdAt} className="shrink-0 text-text-secondary">{formatDateTime(l.createdAt)}</time>
            </li>
          ))}
        </ul>
      </Panel>

      {asking === 'plan' && (
        <Ask
          title="Change plan"
          about="The owner gets an email. Months are added to what is left of the same plan."
          action="Change plan"
          onClose={close}
          run={async (f) => {
            await platformApi.givePlan(id, { plan: String(f.get('plan')), months: Number(f.get('months')), reason: String(f.get('reason')) })
            await done('The plan is changed')
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Plan
              <select name="plan" defaultValue={plan.tier === 'BUSINESS' ? 'BUSINESS' : 'PRO'} className={`h-11 border-border-input ${FIELD}`}>
                <option value="PRO">Pro</option>
                <option value="BUSINESS">Business</option>
                <option value="FREE">Free, from now</option>
              </select>
            </label>
            <Input id="plan-months" name="months" label="Months" type="number" min={1} max={24} defaultValue={1} required />
          </div>
          <Input id="plan-reason" name="reason" label="Reason, for ZYRO only" minLength={5} maxLength={300} required />
        </Ask>
      )}
      {asking === 'pause' && (
        <Ask
          title="Pause this shop?"
          about="Customers see that it is closed and the owner cannot open it. Orders already placed and the register go on."
          action="Pause shop"
          danger
          onClose={close}
          run={async (f) => {
            await platformApi.pause(id, String(f.get('reason')))
            await done('The shop is paused')
          }}
        >
          <Input id="pause-reason" name="reason" label="Reason, which the owner reads" minLength={5} maxLength={300} required />
        </Ask>
      )}
      {asking === 'two-step' && (
        <Ask
          title="Turn off two-step login?"
          about="Be sure you are talking to the owner. Every device is logged out, and they get an email."
          action="Turn off"
          danger
          onClose={close}
          run={async () => {
            await platformApi.removeTwoStep(id)
            await done('Two-step login is off')
          }}
        />
      )}
    </div>
  )
}

/** One shop, for whoever answers its owner. Opening it is written in the shop's activity, where the owner sees it. */
export function PlatformShopPage() {
  const { id } = useParams()
  return <PlatformOnly>{id && <Shop key={id} id={id} />}</PlatformOnly>
}
