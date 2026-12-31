import { useEffect, useState } from 'react'
import type { ShippingZone } from '../types/commerce'
import { storefrontApi } from './storefrontApi'

/** The shop's delivery areas; null until known, and if they cannot be loaded (nothing is promised then). */
export function useDeliveryAreas(storeId: string): ShippingZone[] | null {
  const [areas, setAreas] = useState<ShippingZone[] | null>(null)
  useEffect(() => {
    let cancelled = false
    storefrontApi.listShippingZones(storeId).then((a) => !cancelled && setAreas(a)).catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [storeId])
  return areas
}
