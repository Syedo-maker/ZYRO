import { useEffect, useState } from 'react'
import { PageHeader } from '../../components/page/PageHeader'
import { useAuth } from '../../context/AuthContext'
import { storefrontApi } from '../../lib/storefrontApi'
import { NeedsPermission } from './NeedsPermission'
import { ShippingZonesPanel } from './ShippingZonesPanel'

function ShippingContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const [currency, setCurrency] = useState<string | null>(null)

  useEffect(() => {
    if (!storeId) return
    storefrontApi.getStore(storeId).then((s) => setCurrency(s.currency)).catch(() => setCurrency('USD'))
  }, [storeId])

  if (!storeId) return <p className="text-text-secondary">No store found for this account yet.</p>
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageHeader title="Shipping" />
      {currency && <ShippingZonesPanel storeId={storeId} currency={currency} />}
    </div>
  )
}

/** The delivery rates shoppers choose from at checkout. The same permission as orders. */
export function ShippingPage() {
  return (
    <NeedsPermission permission="orders_write" title="Shipping" what="Shipping needs the Orders permission">
      <ShippingContent />
    </NeedsPermission>
  )
}
