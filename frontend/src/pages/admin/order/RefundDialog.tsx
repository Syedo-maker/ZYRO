import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Alert } from '../../../components/ui/Alert'
import { Button, rowActionStyles } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { FIELD, Input } from '../../../components/ui/Input'
import { formatMoney } from '../../../lib/format'
import { errorMessage, ordersApi, type RefundInput, type RefundPreview } from '../../../lib/ordersApi'
import type { OrderDetail, ReturnRequest } from '../../../types/commerce'

interface RefundDialogProps {
  order: OrderDetail
  storeId: string
  /** The return being refunded: its items are chosen already, and refunding closes it. */
  forReturn?: ReturnRequest
  onClose: () => void
  onRefunded: (order: OrderDetail) => void
}

interface Row {
  key: string
  orderItemId: string
  title: string
  shipped: boolean
  max: number
}

/** A line with units both sent and still in the shop is two rows: they are refunded differently. */
function rowsOf(order: OrderDetail): Row[] {
  return order.items.flatMap((i) =>
    [
      { shipped: false, max: i.refundableUnshipped },
      { shipped: true, max: i.refundableShipped },
    ]
      .filter((r) => r.max > 0)
      .map((r) => ({ key: `${i.id}:${r.shipped}`, orderItemId: i.id, title: i.productTitleSnapshot, ...r })),
  )
}

/** Gives money back, for chosen items or any amount. Money moves, so the amount is on the button. */
export function RefundDialog({ order, storeId, forReturn, onClose, onRefunded }: RefundDialogProps) {
  const inStore = order.channel === 'pos'
  const rows = useMemo(() => (inStore ? [] : rowsOf(order)), [order, inStore])
  const bothKinds = rows.some((r) => r.shipped) && rows.some((r) => !r.shipped)
  const [chosen, setChosen] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.key, String(r.shipped ? Math.min(r.max, forReturn?.items.find((i) => i.orderItemId === r.orderItemId)?.quantity ?? 0) : 0)])),
  )
  const [delivery, setDelivery] = useState(false)
  // Null until the merchant types their own amount; then theirs is used.
  const [amount, setAmount] = useState<string | null>(null)
  const [restock, setRestock] = useState(Boolean(forReturn))
  const [reason, setReason] = useState('')
  const [preview, setPreview] = useState<RefundPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const money = (n: number) => formatMoney(n, order.currency)
  const count = (r: Row) => Math.min(r.max, Math.max(0, Math.floor(Number(chosen[r.key]) || 0)))
  const picked = rows.filter((r) => count(r) > 0)
  const sentPicked = inStore || picked.some((r) => r.shipped)
  const everything = rows.length > 0 && rows.every((r) => count(r) === r.max)

  // What the choice is worth, worked out by the server with discounts and tax.
  const choice = JSON.stringify({ items: picked.map((r) => ({ orderItemId: r.orderItemId, quantity: count(r), shipped: r.shipped })), shipping: delivery })
  useEffect(() => {
    const { items, shipping } = JSON.parse(choice) as { items: NonNullable<RefundInput['items']>; shipping: boolean }
    let current = true
    const body: RefundInput = inStore ? {} : items.length > 0 ? { items, shipping } : { amount: 0.01 }
    const t = setTimeout(() => {
      ordersApi
        .refundPreview(storeId, order.id, body)
        .then((p) => {
          if (!current) return
          // With no items chosen only the limits matter, plus the delivery charge when that is chosen.
          setPreview(items.length > 0 || inStore ? p : { ...p, items: 0, amount: shipping ? p.shipping : 0 })
          setError(null)
        })
        .catch((e) => current && setError(errorMessage(e)))
    }, 200)
    return () => {
      current = false
      clearTimeout(t)
    }
  }, [choice, inStore, storeId, order.id])

  const total = amount === null ? (preview?.amount ?? 0) : Number(amount) || 0
  const tooMuch = preview !== null && total > preview.remaining

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const common = { reason: reason.trim() || undefined, restock: restock || undefined, returnRequestId: forReturn?.id }
    const items = picked.map((r) => ({ orderItemId: r.orderItemId, quantity: count(r), shipped: r.shipped }))
    // Delivery on its own is an amount: there is no item it belongs to.
    const own = amount !== null || items.length === 0
    try {
      onRefunded(await ordersApi.refund(storeId, order.id, inStore ? common : { ...common, items: items.length > 0 ? items : undefined, shipping: delivery || undefined, amount: own ? total : undefined }))
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Refund order #${order.orderNumber}`} size="lg">
      <form onSubmit={submit} className="flex flex-col gap-5">
        {rows.length > 0 && (
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="sr-only">Items to refund</legend>
            <div className="flex items-center justify-between">
              <span aria-hidden="true" className="font-medium">Items</span>
              <button type="button" className={rowActionStyles()} onClick={() => { setChosen(Object.fromEntries(rows.map((r) => [r.key, everything ? '0' : String(r.max)]))); setAmount(null) }}>
                {everything ? 'Clear all' : 'Choose all'}
              </button>
            </div>
            {rows.map((r) => (
              <div key={r.key} className="flex items-center gap-3">
                <label htmlFor={`refund-${r.key}`} className="min-w-0 flex-1 break-words">
                  {r.title}
                  {bothKinds && <span className="text-text-secondary"> ({r.shipped ? 'shipped' : 'not shipped'})</span>}
                </label>
                <input
                  id={`refund-${r.key}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={r.max}
                  value={chosen[r.key]}
                  onChange={(e) => { setChosen({ ...chosen, [r.key]: e.target.value }); setAmount(null) }}
                  className={`h-11 w-20 border-border-input text-right tabular-nums ${FIELD}`}
                />
                <span className="w-12 text-text-secondary tabular-nums">of {r.max}</span>
              </div>
            ))}
          </fieldset>
        )}

        <div className="flex flex-col gap-3 text-sm">
          {!inStore && (preview?.shipping ?? 0) > 0 && (
            <label className="flex items-center gap-2.5">
              <input type="checkbox" checked={delivery} onChange={(e) => { setDelivery(e.target.checked); setAmount(null) }} className="h-4 w-4 accent-brand-ink" />
              Also refund delivery ({money(preview!.shipping)})
            </label>
          )}
          {sentPicked && (
            <label className="flex items-center gap-2.5">
              <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="h-4 w-4 accent-brand-ink" />
              Put the {bothKinds ? 'shipped ' : ''}items back in stock
            </label>
          )}
          {picked.some((r) => !r.shipped) && <p className="text-text-secondary">Items that have not shipped go back in stock.</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {!inStore && (
            <Input
              id="refund-amount"
              label="Amount"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={amount ?? (preview ? String(preview.amount) : '')}
              onChange={(e) => setAmount(e.target.value)}
              error={tooMuch ? `At most ${money(preview!.remaining)} can be refunded.` : undefined}
            />
          )}
          <Input id="refund-reason" label="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        </div>

        {order.payments.some((p) => p.method !== 'stripe') && <Alert tone="info">Send this money back to the customer yourself. ZYRO only records it.</Alert>}
        {error && <Alert>{error}</Alert>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Close</Button>
          <Button type="submit" variant="danger" loading={busy} disabled={total <= 0 || tooMuch || !preview}>
            {total > 0 ? `Refund ${money(total)}` : 'Refund'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
