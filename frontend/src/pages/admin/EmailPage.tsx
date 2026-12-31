import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { UpgradeNotice } from '../../components/billing/UpgradeNotice'
import { PageHeader, Panel } from '../../components/page/PageHeader'
import { SaveBar } from '../../components/page/SaveBar'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FIELD, Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { useAuth } from '../../context/AuthContext'
import { campaignsApi, groupName, peopleText, type Campaign, type CampaignGroups, type CampaignInput } from '../../lib/campaignsApi'
import { offerText } from '../../lib/discounts'
import { formatDate, formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { upgradeHintOf } from '../../lib/billingApi'
import { discountsApi } from '../../lib/shopApi'
import type { DiscountCode } from '../../types/shop'
import { NeedsPermission } from './NeedsPermission'

const BLANK: CampaignInput = { subject: '', body: '', audience: 'all', discountCodeId: null }
const inputOf = (c: CampaignInput): CampaignInput => ({ subject: c.subject, body: c.body, audience: c.audience, discountCodeId: c.discountCodeId })
const same = (a: CampaignInput, b: CampaignInput) => JSON.stringify(a) === JSON.stringify(b)

/** The email as it arrives, drawn by the server that sends it. It cannot be clicked or scrolled: it is a picture of it. */
function Preview({ storeId, input }: { storeId: string; input: CampaignInput }) {
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [height, setHeight] = useState(480)
  const frame = useRef<HTMLIFrameElement>(null)
  const body = JSON.stringify({ ...input, subject: input.subject.trim() || 'Your subject', body: input.body.trim() || 'Your message' })

  useEffect(() => {
    let current = true
    const t = setTimeout(() => {
      campaignsApi
        .preview(storeId, JSON.parse(body) as CampaignInput)
        .then((r) => {
          if (!current) return
          setHtml(r.html)
          setError(null)
        })
        .catch((e) => current && setError(errorMessage(e)))
    }, 400)
    return () => {
      current = false
      clearTimeout(t)
    }
  }, [storeId, body])

  return (
    <div className="flex flex-col gap-3">
      {error && <Alert>{error}</Alert>}
      {html ? (
        <iframe
          ref={frame}
          title="How the email looks"
          // No scripts, no links out; `allow-same-origin` only lets this page measure how tall it is.
          sandbox="allow-same-origin"
          tabIndex={-1}
          srcDoc={html}
          onLoad={() => setHeight(Math.ceil(frame.current?.contentDocument?.body.getBoundingClientRect().bottom ?? 464) + 16)}
          style={{ height }}
          className="pointer-events-none w-full rounded-control border border-border bg-white"
        />
      ) : (
        !error && <Spinner label="Drawing the email" />
      )}
    </div>
  )
}

function SentEmail({ campaign, storeId, currency }: { campaign: Campaign; storeId: string; currency: string }) {
  const r = campaign.results
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageHeader title={campaign.subject} badge={campaign.status === 'sending' ? <Badge tone="warning">Sending</Badge> : undefined} />
      {r && (
        <section aria-label="Results" className="brand-block rounded-2xl p-6">
          <p className="text-4xl font-bold tracking-tight tabular-nums">{formatMoney(r.sales, currency)}</p>
          <p className="mt-1 text-sm">{r.orders} {r.orders === 1 ? 'order' : 'orders'} from its readers in the 7 days after</p>
        </section>
      )}
      <Panel title="Sent">
        <dl className="flex flex-col gap-3 text-sm">
          {[
            ['To', groupName(campaign.audience)],
            ...(campaign.sentAt ? [['On', formatDate(campaign.sentAt)]] : []),
            ...(r ? [['Sent', campaign.status === 'sending' ? `${r.sent} of ${r.recipients}` : peopleText(r.sent)]] : []),
            ...(r && r.failed > 0 ? [['Could not be delivered', String(r.failed)]] : []),
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-text-secondary">{label}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Preview storeId={storeId} input={inputOf(campaign)} />
    </div>
  )
}

function DraftEmail({ storeId, saved, currency, isOwner, onSaved }: { storeId: string; saved: Campaign | null; currency: string; isOwner: boolean; onSaved: (c: Campaign) => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const start = saved ? inputOf(saved) : BLANK
  const [form, setForm] = useState<CampaignInput>(start)
  const [who, setWho] = useState<CampaignGroups | null>(null)
  const [codes, setCodes] = useState<DiscountCode[]>([])
  const [busy, setBusy] = useState<'save' | 'test' | 'send' | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [asking, setAsking] = useState<'send' | 'delete' | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const set = (change: Partial<CampaignInput>) => setForm((f) => ({ ...f, ...change }))

  useEffect(() => {
    campaignsApi.groups(storeId).then(setWho).catch(setError)
    discountsApi.list(storeId).then(setCodes).catch(() => undefined) // a code is optional
  }, [storeId])

  const group = who?.groups.find((g) => g.audience === form.audience)
  const people = group?.people ?? 0
  const left = who ? Math.max(0, who.allowance.limit - who.allowance.used) : 0
  const changed = !same(form, start)

  /** What is on the screen is what is tested or sent, so it is saved first. */
  async function save(): Promise<Campaign> {
    if (saved && !changed) return saved
    const row = saved ? await campaignsApi.update(storeId, saved.id, form) : await campaignsApi.create(storeId, form)
    setForm(inputOf(row))
    onSaved(row)
    return row
  }
  async function run(what: 'save' | 'test' | 'send', action: () => Promise<void>) {
    setBusy(what)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
      setAsking(null)
    }
  }
  const test = () => run('test', async () => {
    const { to } = await campaignsApi.test(storeId, (await save()).id)
    toast.success(`Test sent to ${to}`)
  })
  const send = () => run('send', async () => {
    onSaved(await campaignsApi.send(storeId, (await save()).id))
  })
  const remove = () => run('save', async () => {
    await campaignsApi.remove(storeId, saved!.id)
    toast.success('Draft deleted')
    navigate('/admin/marketing/emails', { replace: true })
  })
  /** The browser points at a field left empty. */
  const complete = () => formRef.current?.reportValidity() ?? false

  // A code that has ended since the draft was saved stays in the list, so the draft says what it holds.
  const usable = codes.filter((c) => !c.automatic && (c.status === 'active' || c.id === form.discountCodeId))
  const cannot = who && !who.emailReady ? 'Emails cannot be sent yet: sending is not set up on this site.' : who && people === 0 ? 'Nobody here has agreed to emails yet. Customers agree with a tick at checkout.' : null

  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <PageHeader title={saved ? 'Email' : 'Write email'} badge={saved ? <Badge tone="neutral">Draft</Badge> : undefined}>
        {who?.emailReady && <Button variant="secondary" loading={busy === 'test'} disabled={busy !== null} onClick={() => complete() && void test()}>Send me a test</Button>}
        <Button disabled={!who || cannot !== null || busy !== null} onClick={() => complete() && setAsking('send')}>Send</Button>
      </PageHeader>
      {error != null && (upgradeHintOf(error) ? <UpgradeNotice error={error} isOwner={isOwner} /> : <Alert>{errorMessage(error)}</Alert>)}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <form ref={formRef} onSubmit={(e: FormEvent) => { e.preventDefault(); void run('save', async () => { await save(); toast.success('Draft saved') }) }} className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="email-to" className="text-sm font-medium">To</label>
            <select id="email-to" value={form.audience} onChange={(e) => set({ audience: e.target.value })} className={`h-11 w-full border-border-input ${FIELD}`}>
              {who && !group && <option value={form.audience}>{groupName(form.audience)} (0)</option>}
              {(who?.groups ?? []).map((g) => <option key={g.audience} value={g.audience}>{groupName(g.audience)} ({g.people})</option>)}
            </select>
            {who && <p className={`text-sm ${people > left ? 'text-danger' : 'text-text-secondary'}`}>{cannot ?? `${left.toLocaleString()} of ${who.allowance.limit.toLocaleString()} emails left this month`}</p>}
          </div>
          <Input id="email-subject" label="Subject" required maxLength={120} value={form.subject} onChange={(e) => set({ subject: e.target.value })} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="email-body" className="text-sm font-medium">Message</label>
            <textarea id="email-body" required rows={9} maxLength={5000} value={form.body} onChange={(e) => set({ body: e.target.value })} className={`border-border-input py-3 leading-relaxed ${FIELD}`} />
          </div>
          {usable.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="email-code" className="text-sm font-medium">Discount code</label>
              <select id="email-code" value={form.discountCodeId ?? ''} onChange={(e) => set({ discountCodeId: e.target.value || null })} className={`h-11 w-full border-border-input ${FIELD}`}>
                <option value="">None</option>
                {usable.map((c) => <option key={c.id} value={c.id}>{c.code}: {offerText(c, currency)}</option>)}
              </select>
            </div>
          )}
          {saved && <button type="button" onClick={() => setAsking('delete')} className={`self-start ${rowActionStyles('danger')}`}>Delete draft</button>}
          <SaveBar changed={changed} busy={busy === 'save'} error={null} onDiscard={() => setForm(start)} />
        </form>
        <Preview storeId={storeId} input={form} />
      </div>

      {asking === 'send' && (
        <Dialog open onClose={() => setAsking(null)} title={`Send to ${peopleText(people)}?`}>
          <p className="text-sm text-text-secondary">It goes out now and cannot be called back.</p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="secondary" disabled={busy !== null} onClick={() => setAsking(null)}>Close</Button>
            <Button loading={busy === 'send'} onClick={() => void send()}>Send now</Button>
          </div>
        </Dialog>
      )}
      {asking === 'delete' && (
        <Dialog open onClose={() => setAsking(null)} title="Delete this draft?">
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAsking(null)}>Close</Button>
            <Button variant="danger" loading={busy === 'save'} onClick={() => void remove()}>Delete draft</Button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

function EmailContent() {
  const { activeStore } = useAuth()
  const { campaignId } = useParams()
  const navigate = useNavigate()
  const storeId = activeStore?.id
  const [campaign, setCampaign] = useState<Campaign | null>(null)
  const [currency, setCurrency] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!storeId) return
    campaignsApi.list(storeId).then((l) => setCurrency(l.currency)).catch((e) => setError(errorMessage(e)))
  }, [storeId])

  const load = useCallback(async () => {
    if (storeId && campaignId) setCampaign(await campaignsApi.get(storeId, campaignId))
  }, [storeId, campaignId])
  // One just created is already here.
  const have = campaign?.id
  useEffect(() => {
    if (campaignId && have !== campaignId) load().catch((e) => setError(errorMessage(e)))
  }, [load, campaignId, have])

  // While it goes out, the numbers move.
  const sending = campaign?.status === 'sending'
  useEffect(() => {
    if (!sending) return
    const t = setInterval(() => void load().catch(() => undefined), 3000)
    return () => clearInterval(t)
  }, [sending, load])

  if (!activeStore || !storeId) return <p className="text-sm text-text-secondary">Create a shop first.</p>
  if (error) return <Alert>{error}</Alert>
  if (!currency || (campaignId && campaign?.id !== campaignId)) return <Spinner label="Loading the email" />
  if (campaign && campaign.status !== 'draft') return <SentEmail campaign={campaign} storeId={storeId} currency={currency} />
  return (
    <DraftEmail
      storeId={storeId}
      saved={campaign}
      currency={currency}
      isOwner={activeStore.role === 'owner'}
      onSaved={(c) => {
        setCampaign(c)
        if (!campaignId) navigate(`/admin/marketing/emails/${c.id}`, { replace: true })
      }}
    />
  )
}

/** Writing one email, and once it is sent, what it brought in. */
export function EmailPage() {
  return (
    <NeedsPermission permission="discounts_write" title="Email" what="Emails need the Discounts permission">
      <EmailContent />
    </NeedsPermission>
  )
}
