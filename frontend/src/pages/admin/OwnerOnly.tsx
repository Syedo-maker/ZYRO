import type { ReactNode } from 'react'
import { PageHeader } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { useAuth } from '../../context/AuthContext'

type Shop = NonNullable<ReturnType<typeof useAuth>['activeStore']>

/** A settings page: its title, then the page itself for the shop's owner and one line for anyone else. The server refuses them too. */
export function OwnerOnly({ title, children }: { title: string; children: (shop: Shop) => ReactNode }) {
  const { activeStore } = useAuth()
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <div className="print:hidden"><PageHeader title={title} /></div>
      {!activeStore ? (
        <p className="text-sm text-text-secondary">Create a shop first.</p>
      ) : activeStore.role !== 'owner' ? (
        <Alert tone="info">Only the shop owner can change the shop's settings.</Alert>
      ) : (
        children(activeStore)
      )}
    </div>
  )
}
