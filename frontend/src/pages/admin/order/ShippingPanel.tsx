import { useState, type FormEvent } from 'react'
import { Panel } from '../../../components/page/PageHeader'
import { Alert } from '../../../components/ui/Alert'
import { Button, rowActionStyles } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { FIELD, Input } from '../../../components/ui/Input'
import { useToast } from '../../../components/ui/useToast'
import { formatDateTime } from '../../../lib/format'
import { itemsText } from '../../../lib/orderHistory'
import { canShip } from '../../../lib/orderStatus'
import { errorMessage, ordersApi, type ParcelInput } from '../../../lib/ordersApi'
import type { OrderDetail, OrderShipment } from '../../../types/commerce'

interface Props {
  order: OrderDetail
  storeId: string
  onChanged: (order: OrderDetail) => void
}

const PARCEL_LABEL: Record<OrderShipment['status'], string> = { pending: 'Packed, not sent yet', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' }

/** Sends some or all of what is left, or changes a parcel's courier details. */
function ParcelDialog({ order, storeId, parcel, onClose, onChanged }: Props & { parcel?: OrderShipment; onClose: () => void }) {
  const waiting = order.items.filter((i) => i.toShipQuantity > 0)
  const [quantities, setQuantities] = useState<Record<string, string>>(() => Object.fromEntries(waiting.map((i) => [i.id, String(i.toShipQuantity)])))
  const [carrier, setCarrier] = useState(parcel?.carrier ?? '')
  const [tracking, setTracking] = useState(parcel?.trackingNumber ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const units = waiting.reduce((n, i) => n + (Number(quantities[i.id]) || 0), 0)
  const email = order.customer?.email ?? order.guestEmail

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const details: ParcelInput = { carrier: carrier.trim(), trackingNumber: tracking.trim() }
    try {
      const updated = parcel
        ? await ordersApi.updateShipment(storeId, order.id, parcel.id, details)
        : await ordersApi.addShipment(storeId, order.id, {
            ...details,
            items: waiting.map((i) => ({ orderItemId: i.id, quantity: Number(quantities[i.id]) || 0 })).filter((i) => i.quantity > 0),
          })
      onChanged(updated)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={onClose} title={parcel ? 'Courier details' : 'Mark as shipped'}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {!parcel && (
          <ul role="list" className="flex flex-col gap-2 text-sm">
            {waiting.map((i) => (
              <li key={i.id} className="flex items-center gap-3">
                <label htmlFor={`ship-${i.id}`} className="min-w-0 flex-1 break-words">{i.productTitleSnapshot}</label>
                <input
                  id={`ship-${i.id}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={i.toShipQuantity}
                  required
                  value={quantities[i.id]}
                  onChange={(e) => setQuantities({ ...quantities, [i.id]: e.target.value })}
                  className={`h-11 w-20 border-border-input text-right tabular-nums ${FIELD}`}
                />
                <span className="w-12 text-text-secondary tabular-nums">of {i.toShipQuantity}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input id="parcel-carrier" label="Courier (optional)" value={carrier} onChange={(e) => setCarrier(e.target.value)} maxLength={100} />
          <Input id="parcel-tracking" label="Tracking number (optional)" value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={100} />
        </div>
        {!parcel && email && <p className="text-sm text-text-secondary">The customer is told by email.</p>}
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Close</Button>
          <Button type="submit" loading={busy} disabled={!parcel && units === 0}>{parcel ? 'Save details' : 'Mark as shipped'}</Button>
        </div>
      </form>
    </Dialog>
  )
}

/** What is still to send, and every parcel that left. */
export function ShippingPanel(props: Props) {
  const { order, storeId, onChanged } = props
  const [open, setOpen] = useState<'new' | OrderShipment | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const waiting = order.items.filter((i) => i.toShipQuantity > 0)
  const parcels = order.shipments.filter((s) => s.status !== 'cancelled')
  const mayShip = canShip(order) && !order.refundInProgress && waiting.length > 0

  async function move(parcel: OrderShipment, status: 'shipped' | 'delivered') {
    setBusy(true)
    try {
      onChanged(await ordersApi.updateShipment(storeId, order.id, parcel.id, { status }))
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (!mayShip && parcels.length === 0) return null
  return (
    <Panel title="Shipping">
      <ul role="list" className="flex flex-col divide-y divide-border">
        {parcels.map((p, i) => (
          <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
            <div className="flex min-w-0 flex-col gap-1 text-sm">
              <span className="font-medium">{parcels.length > 1 ? `Parcel ${i + 1}: ${PARCEL_LABEL[p.status].toLowerCase()}` : PARCEL_LABEL[p.status]}</span>
              <span className="break-words text-text-secondary">{itemsText(p.items)}</span>
              {(p.carrier || p.trackingNumber) && <span className="break-words text-text-secondary">{[p.carrier, p.trackingNumber && `tracking number ${p.trackingNumber}`].filter(Boolean).join(', ')}</span>}
              {(p.deliveredAt ?? p.shippedAt) && <span className="text-text-secondary">{formatDateTime((p.deliveredAt ?? p.shippedAt)!)}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" className={rowActionStyles()} onClick={() => setOpen(p)}>{p.carrier || p.trackingNumber ? 'Edit courier details' : 'Add courier details'}</button>
              {p.status === 'shipped' && <Button variant="secondary" size="sm" disabled={busy} onClick={() => void move(p, 'delivered')}>Mark as delivered</Button>}
              {p.status === 'pending' && <Button variant="secondary" size="sm" disabled={busy} onClick={() => void move(p, 'shipped')}>Mark as shipped</Button>}
            </div>
          </li>
        ))}
        {mayShip && (
          <li className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
            <div className="flex min-w-0 flex-col gap-1 text-sm">
              <span className="font-medium">To ship</span>
              <span className="break-words text-text-secondary">{itemsText(waiting.map((i) => ({ title: i.productTitleSnapshot, quantity: i.toShipQuantity })))}</span>
            </div>
            <Button disabled={busy} onClick={() => setOpen('new')}>Mark as shipped</Button>
          </li>
        )}
      </ul>
      {open && <ParcelDialog {...props} parcel={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </Panel>
  )
}
