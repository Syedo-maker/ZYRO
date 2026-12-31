import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { buttonStyles } from '../../components/ui/Button'
import { PageHeader } from '../../components/page/PageHeader'
import { useAuth } from '../../context/AuthContext'
import { homeLabel, homePath } from '../../lib/navigation'
import { can, type StorePermission } from '../../lib/permissions'

/**
 * Shows a page only to someone with the permission it needs. Anyone else (a cashier opening Orders,
 * say) sees the page's title, one line saying what is missing and the way to their own home: no tabs, filters
 * or other buttons, no empty tables, and no request for data they would only be refused. The server
 * refuses them either way; this keeps the page from showing anything beyond that.
 */
export function NeedsPermission({ permission, title, what, children }: { permission: StorePermission | readonly StorePermission[]; title: string; what: string; children: ReactNode }) {
  const { user, stores, activeStore } = useAuth()
  const { pathname } = useLocation()
  if (can(activeStore, permission)) return <>{children}</>
  const home = homePath(user, stores, activeStore)
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageHeader title={title} />
      <Alert tone="info">{what}, which your account does not have in this shop. Ask the shop owner if you need it.</Alert>
      {home !== pathname && <Link to={home} className={buttonStyles({ className: 'self-start' })}>{homeLabel(home)}</Link>}
    </div>
  )
}
