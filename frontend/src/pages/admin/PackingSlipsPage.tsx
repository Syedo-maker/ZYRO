import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { PageHeader } from '../../components/page/PageHeader'
import { Button } from '../../components/ui/Button'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { formatDate, formatMoney } from '../../lib/format'
import { errorMessage, ordersApi } from '../../lib/ordersApi'
import { slipIds } from '../../lib/packingSlips'
import type { Order } from '../../types/commerce'
import { NeedsPermission } from './NeedsPermission'

/** One order per sheet: who it goes to and what goes in the box. The courier sees the cash to collect. */
function Slip({ order, storeName }: { order: Order; storeName: string }) {
  const a = order.shippingAddress
  const phone = a?.phone ?? order.customer?.phone
  const cash = order.payments.find((p) => p.method === 'cod' && p.status === 'pending')
  // What still goes out; once everything left, the whole order, for printing a slip again.
  const left = order.items.filter((i) => i.toShipQuantity > 0)
  const lines = left.length > 0 ? left.map((i) => ({ ...i, units: i.toShipQuantity })) : order.items.map((i) => ({ ...i, units: i.quantity - i.returnedQuantity })).filter((i) => i.units > 0)
  return (
    <article aria-label={`Packing slip for order ${order.orderNumber}`} className="paper flex flex-col gap-8 rounded-2xl border border-border p-8 print:rounded-none print:border-0 print:p-0">
      <header className="flex items-start justify-between gap-6">
        <span className="text-xl font-bold">{storeName}</span>
        <div className="text-right">
          <p className="text-xl font-bold">Order #{order.orderNumber}</p>
          <p>{formatDate(order.createdAt)}</p>
        </div>
      </header>
      <div className="flex flex-wrap justify-between gap-6">
        <address className="flex min-w-0 flex-col break-words not-italic">
          <span className="font-semibold">Deliver to</span>
          <span>{order.shippingName ?? order.customer?.name}</span>
          <span>{[a?.line1, a?.line2].filter(Boolean).join(', ')}</span>
          <span>{[a?.city, a?.state, a?.postalCode].filter(Boolean).join(', ')}</span>
          {phone && <span>{phone}</span>}
        </address>
        {cash && (
          <div className="text-right">
            <p className="font-semibold">Cash to collect</p>
            <p className="text-xl font-bold tabular-nums">{formatMoney(cash.amount, order.currency)}</p>
          </div>
        )}
      </div>
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-current">
            <th scope="col" className="py-2 font-semibold">Item</th>
            <th scope="col" className="py-2 text-right font-semibold">Quantity</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((i) => (
            <tr key={i.id} className="border-b border-border">
              <td className="break-words py-2 pr-4">{i.productTitleSnapshot}</td>
              <td className="py-2 text-right tabular-nums">{i.units}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  )
}

function PackingSlips() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const [params] = useSearchParams()
  const ids = params.get('ids')
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    setError(null)
    Promise.all(slipIds(ids).map((id) => ordersApi.get(storeId, id)))
      .then((o) => current && setOrders(o))
      .catch((e) => current && setError(errorMessage(e, 'Could not load these orders.')))
    return () => {
      current = false
    }
  }, [storeId, ids, attempt])

  if (!activeStore) return <p className="text-text-secondary">No store found for this account yet.</p>
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="print:hidden">
        <PageHeader title="Packing slips">
          <Button disabled={!orders?.length} onClick={() => window.print()}>Print</Button>
        </PageHeader>
      </div>
      {error ? (
        <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : !orders ? (
        <div className="flex justify-center py-16"><Spinner label="Loading packing slips" /></div>
      ) : orders.length === 0 ? (
        <p className="text-text-secondary">Choose orders on the Orders page first.</p>
      ) : (
        orders.map((o) => (
          <div key={o.id} className="break-after-page last:break-after-auto"><Slip order={o} storeName={activeStore.name} /></div>
        ))
      )}
    </div>
  )
}

export function PackingSlipsPage() {
  return (
    <NeedsPermission permission="orders_write" title="Packing slips" what="Packing slips need the Orders permission">
      <PackingSlips />
    </NeedsPermission>
  )
}
