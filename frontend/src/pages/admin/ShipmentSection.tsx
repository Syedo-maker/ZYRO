import { useState } from 'react'
import { Panel } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { formatDateTime } from '../../lib/format'
import { errorMessage, ordersApi } from '../../lib/ordersApi'
import type { Order, ShipmentStatus } from '../../types/commerce'

const STATUS_LABEL: Record<ShipmentStatus, string> = {
  pending: 'Not shipped yet',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

interface ShipmentSectionProps {
  order: Order
  storeId: string
  onChanged: (order: Order) => void
}

/** Carrier, tracking number and the forward-only shipped, delivered steps for an online order. */
export function ShipmentSection({ order, storeId, onChanged }: ShipmentSectionProps) {
  const shipment = order.shipment
  const [carrier, setCarrier] = useState(shipment?.carrier ?? '')
  const [tracking, setTracking] = useState(shipment?.trackingNumber ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const status: ShipmentStatus | null = shipment?.status ?? null
  const canEdit = status === null || status === 'pending' || status === 'shipped'
  const canShip = status === null || status === 'pending'
  const canDeliver = status === 'shipped'

  async function save(next?: ShipmentStatus) {
    setBusy(true)
    setError(null)
    try {
      const updated = await ordersApi.updateShipment(storeId, order.id, {
        carrier: carrier.trim() || undefined,
        trackingNumber: tracking.trim() || undefined,
        ...(next ? { status: next } : {}),
      })
      onChanged(updated)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Shipment" action={<span className="text-sm text-text-secondary">{status ? STATUS_LABEL[status] : 'Not shipped yet'}</span>}>
      <div className="flex flex-col gap-4">
      {shipment?.shippedAt && <p className="text-sm text-text-secondary">Shipped {formatDateTime(shipment.shippedAt)}</p>}
      {shipment?.deliveredAt && <p className="text-sm text-text-secondary">Delivered {formatDateTime(shipment.deliveredAt)}</p>}
      {error && <Alert>{error}</Alert>}

      {canEdit ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input id="ship-carrier" label="Carrier" value={carrier} onChange={(e) => setCarrier(e.target.value)} maxLength={100} />
            <Input id="ship-tracking" label="Tracking number" value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={100} />
          </div>
          <div className="flex flex-wrap gap-2">
            {canShip && <Button disabled={busy} onClick={() => void save('shipped')}>Mark shipped</Button>}
            {canDeliver && <Button disabled={busy} onClick={() => void save('delivered')}>Mark delivered</Button>}
            <Button variant="secondary" disabled={busy || (!carrier.trim() && !tracking.trim())} onClick={() => void save()}>
              Save details
            </Button>
          </div>
        </>
      ) : (
        <p className="text-sm">
          {shipment?.carrier ?? 'No carrier'}
          {shipment?.trackingNumber ? `, tracking ${shipment.trackingNumber}` : ''}
        </p>
      )}
      </div>
    </Panel>
  )
}
