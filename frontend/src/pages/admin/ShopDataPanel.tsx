import { useState } from 'react'
import { ExportButton } from '../../components/page/ExportButton'
import { Panel } from '../../components/page/PageHeader'
import { rowActionStyles } from '../../components/ui/Button'
import { PasswordDialog } from '../../components/ui/PasswordDialog'
import { useToast } from '../../components/ui/useToast'
import { useAuth } from '../../context/AuthContext'
import { formatDate } from '../../lib/format'
import { shopDataApi } from '../../lib/shopDataApi'
import type { MyStore } from '../../types/store'

/** Taking everything out of ZYRO, and leaving it. */
export function ShopDataPanel({ shop }: { shop: MyStore }) {
  const { refreshStores } = useAuth()
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  return (
    <Panel title="Your shop's data">
      <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <p className="text-sm text-text-secondary">Products, orders, customers and settings, in one file</p>
        <ExportButton type="json" path={`/stores/${shop.id}/data`} name={`${shop.slug}-data`} what="your shop's data" />
      </div>
      <div className="flex items-start justify-between gap-4 pt-4">
        <p className="text-sm text-text-secondary">{shop.deleteAt ? `Will be deleted on ${formatDate(shop.deleteAt)}` : 'Delete your shop and everything in it'}</p>
        {!shop.deleteAt && <button type="button" className={rowActionStyles('danger')} onClick={() => setAsking(true)}>Delete shop</button>}
      </div>
      {asking && (
        <PasswordDialog
          title={`Delete ${shop.name}?`}
          action="Delete shop"
          onClose={() => setAsking(false)}
          onConfirm={async (password) => {
            const { deleteAt } = await shopDataApi.askDeletion(shop.id, password)
            setAsking(false)
            toast.success(`Your shop is closed and will be deleted on ${formatDate(deleteAt)}`)
            await refreshStores()
          }}
        >
          It closes now. In 30 days its products, orders and customers are deleted for good. You can change your mind until then.
        </PasswordDialog>
      )}
    </Panel>
  )
}
