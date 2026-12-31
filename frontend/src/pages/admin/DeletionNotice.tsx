import { useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { rowActionStyles } from '../../components/ui/Button'
import { useToast } from '../../components/ui/useToast'
import { useAuth } from '../../context/AuthContext'
import { formatDate } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { shopDataApi } from '../../lib/shopDataApi'
import type { MyStore } from '../../types/store'

/** On every page of a shop whose owner asked for it to be deleted, with the way out. */
export function DeletionNotice({ shop }: { shop: MyStore }) {
  const { refreshStores } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function keep() {
    setBusy(true)
    try {
      await shopDataApi.stopDeletion(shop.id)
      await refreshStores()
      toast.success('Your shop stays. Open it again when you are ready.')
    } catch (e) {
      toast.error(errorMessage(e))
      setBusy(false)
    }
  }
  return (
    <div className="mb-5 print:hidden">
      <Alert>
        {shop.name} will be deleted on {formatDate(shop.deleteAt!)}.{' '}
        {shop.role === 'owner' && <button type="button" disabled={busy} onClick={() => void keep()} className={rowActionStyles()}>Keep my shop</button>}
      </Alert>
    </div>
  )
}
