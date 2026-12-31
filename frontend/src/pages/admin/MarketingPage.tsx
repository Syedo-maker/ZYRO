import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { PageHeader } from '../../components/page/PageHeader'
import { Spinner } from '../../components/ui/Spinner'
import { offerText, runsText } from '../../lib/discounts'
import { errorMessage } from '../../lib/ordersApi'
import { discountsApi } from '../../lib/shopApi'
import { CreateDiscountDialog, EditDiscountDialog } from './DiscountDialogs'
import { ProductFeedPanel } from './ProductFeedPanel'
import { MarketingInsights } from './MarketingInsights'
import { storefrontApi } from '../../lib/storefrontApi'
import type { DiscountCode, DiscountStatus } from '../../types/shop'
import { NeedsPermission } from './NeedsPermission'

const STATUS: Record<DiscountStatus, { label: string; tone: 'success' | 'neutral' | 'warning' | 'danger' }> = {
  active: { label: 'Active', tone: 'success' },
  inactive: { label: 'Switched off', tone: 'neutral' },
  scheduled: { label: 'Not started', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'warning' },
  used_up: { label: 'Used up', tone: 'warning' },
}

/** Discounts: what exists, how much each has been used, and switching them on and off. */
function MarketingContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const [codes, setCodes] = useState<DiscountCode[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<DiscountCode | null>(null)
  const [currency, setCurrency] = useState('USD')

  const load = useCallback(async () => {
    if (!storeId) return
    setCodes(await discountsApi.list(storeId))
  }, [storeId])

  useEffect(() => {
    load().catch((e) => setError(errorMessage(e)))
  }, [load])

  useEffect(() => {
    if (!storeId) return
    storefrontApi.getStore(storeId).then((s) => setCurrency(s.currency)).catch(() => undefined)
  }, [storeId])

  async function toggle(c: DiscountCode) {
    setError(null)
    try {
      await discountsApi.update(storeId!, c.id, { active: !c.active })
      setNotice(`${c.code} is now ${c.active ? 'switched off' : 'switched on'}.`)
      await load()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  if (!activeStore) return <p className="text-sm text-text-secondary">Create a shop first.</p>

  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <PageHeader title="Marketing">
        <Button onClick={() => setCreating(true)}>Create discount</Button>
      </PageHeader>

      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {codes === null && !error && <Spinner label="Loading discounts" />}

      {codes?.length === 0 && (
        <div className="rounded-2xl border border-border bg-surface px-6 py-14 text-center">
          <h2 className="font-display text-base font-bold">No discounts yet</h2>
          <p className="mt-1 text-sm text-text-secondary">Run a sale, or give a customer a code.</p>
        </div>
      )}

      {codes && codes.length > 0 && (
        // `relative` keeps the screen-reader-only header text (absolutely positioned) inside the
        // scroll box; without it, it escapes and makes the whole page scroll sideways on a phone.
        <div className="relative overflow-x-auto rounded-2xl border border-border bg-surface">
          <table className="w-full text-sm">
            <caption className="sr-only">Discounts</caption>
            <thead>
              <tr className="border-b border-border text-left text-text-secondary">
                <th scope="col" className="px-4 py-2.5 font-medium">Name</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Discount</th>
                <th scope="col" className="hidden px-4 py-2.5 font-medium lg:table-cell">Runs</th>
                <th scope="col" className="hidden px-4 py-2.5 font-medium md:table-cell">Used</th>
                <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">Status</th>
                <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {codes.map((c) => (
                <tr key={c.id} className="border-b border-border last:border-0">
                  <th scope="row" className="px-4 py-3 text-left font-semibold">
                    {c.code}
                    {c.automatic && <span className="block font-normal text-text-secondary">Automatic</span>}
                    <span className="mt-1 block sm:hidden"><Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge></span>
                  </th>
                  <td className="px-4 py-3">{offerText(c, currency)}</td>
                  <td className="hidden px-4 py-3 text-text-secondary lg:table-cell">{runsText(c) || 'Always'}</td>
                  <td className="hidden px-4 py-3 tabular-nums md:table-cell">{c.usageLimit ? `${c.usageCount} of ${c.usageLimit}` : c.usageCount}</td>
                  <td className="hidden px-4 py-3 sm:table-cell"><Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge></td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-4">
                      <button onClick={() => setEditing(c)} className={rowActionStyles()} aria-label={`Edit ${c.code}`}>Edit</button>
                      <button onClick={() => void toggle(c)} className={rowActionStyles()} aria-label={`${c.active ? 'Switch off' : 'Switch on'} ${c.code}`}>
                        {c.active ? 'Switch off' : 'Switch on'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ProductFeedPanel slug={activeStore.slug} />
      <MarketingInsights storeId={activeStore.id} />

      {creating && (
        <CreateDiscountDialog
          storeId={activeStore.id}
          currency={currency}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false)
            setNotice('Discount created.')
            void load()
          }}
        />
      )}
      {editing && (
        <EditDiscountDialog
          storeId={activeStore.id}
          discount={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            setNotice('Discount saved.')
            void load()
          }}
        />
      )}
    </div>
  )
}

/** Only for someone with discounts_write; anyone else sees just the page's title and what is missing. */
export function MarketingPage() {
  return (
    <NeedsPermission permission="discounts_write" title="Marketing" what="Marketing needs the Discounts permission">
      <MarketingContent />
    </NeedsPermission>
  )
}
