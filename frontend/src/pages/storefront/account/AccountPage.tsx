import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ShopBackLink } from '../../../components/nav/ShopBackLink'
import { AccountDetails } from '../../../components/account/AccountDetails'
import { useAuth } from '../../../context/AuthContext'
import { useStore } from '../../../context/StoreContext'
import { OrderStatusBadge } from '../../../components/OrderStatusBadge'
import { Alert } from '../../../components/ui/Alert'
import { Button, rowActionStyles } from '../../../components/ui/Button'
import { Spinner } from '../../../components/ui/Spinner'
import { formatDate, formatMoney } from '../../../lib/format'
import { addressLine, addressesApi, type SavedAddress } from '../../../lib/addressesApi'
import { errorMessage } from '../../../lib/ordersApi'
import { accountApi } from '../../../lib/shopApi'
import type { Order } from '../../../types/commerce'
import { usePageMeta } from '../../../lib/pageMeta'
import { SessionPending } from '../../../components/ui/RequestStates'

const PAGE = 10

/** Kept at checkout, to pick from next time. Nothing is shown until there is one. */
function Addresses() {
  const [list, setList] = useState<SavedAddress[]>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    addressesApi.list().then(setList).catch((e) => setError(errorMessage(e, 'Could not load your addresses.')))
  }, [])

  async function remove(address: SavedAddress) {
    setError(null)
    try {
      await addressesApi.remove(address.id)
      setList((cur) => cur.filter((a) => a.id !== address.id))
    } catch (e) {
      setError(errorMessage(e, 'Could not delete the address.'))
    }
  }

  if (list.length === 0 && !error) return null
  return (
    <section aria-labelledby="addresses-heading" className="flex flex-col gap-4">
      <h2 id="addresses-heading" className="font-serif text-4xl leading-none tracking-tight">Your addresses</h2>
      {error && <Alert>{error}</Alert>}
      <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface px-4">
        {list.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-4 py-4 text-sm">
            <div className="min-w-0 break-words">
              <p className="font-semibold">{a.name}</p>
              <p className="text-text-secondary">{addressLine(a)}</p>
            </div>
            <button type="button" onClick={() => void remove(a)} aria-label={`Delete the address ${a.line1}`} className={rowActionStyles('danger')}>Delete</button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The signed-in shopper's page: who they are, and every order they have placed at this store. */
export function AccountPage() {
  const store = useStore()
  usePageMeta({ title: `Your account | ${store.name}`, description: `Your account at ${store.name}.`, robots: 'noindex' })
  const { user, isAuthenticated, isLoading, sessionError, logout } = useAuth()
  const navigate = useNavigate()
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  const load = useCallback(
    async (offset: number) => {
      const r = await accountApi.myOrders(store.id, { limit: PAGE, offset })
      setTotal(r.pagination.total)
      setOrders((cur) => (offset === 0 ? r.data : [...(cur ?? []), ...r.data]))
    },
    [store.id]
  )

  useEffect(() => {
    if (!isAuthenticated) return
    load(0).catch((e) => setError(errorMessage(e)))
  }, [isAuthenticated, load])

  if (isLoading || sessionError) return <SessionPending inline label="Loading your account" />
  if (!isAuthenticated) return <Navigate to={`/store/${store.slug}/account/login?next=${encodeURIComponent(`/store/${store.slug}/account`)}`} replace />

  async function showMore() {
    setLoadingMore(true)
    try {
      await load(orders?.length ?? 0)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <ShopBackLink className="-mb-6" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="title">{user?.name ? `Hello, ${user.name}` : 'Your account'}</h1>
          <p className="mt-1 text-sm text-text-secondary">{user?.email}</p>
        </div>
        <Button
          variant="secondary"
          onClick={async () => {
            await logout()
            navigate(`/store/${store.slug}`)
          }}
        >
          Sign out
        </Button>
      </div>

      <section aria-labelledby="orders-heading" className="flex flex-col gap-4">
        <h2 id="orders-heading" className="font-serif text-4xl leading-none tracking-tight">
          Your orders
        </h2>
        {error && <Alert>{error}</Alert>}
        {orders === null && !error && <Spinner label="Loading your orders" />}
        {orders?.length === 0 && (
          <div className="rounded-2xl border border-border bg-surface px-6 py-12 text-center">
            <p className="text-sm text-text-secondary">You have no orders at {store.name} yet.</p>
            <Link to={`/store/${store.slug}/products`} className="mt-3 inline-block text-sm font-semibold text-brand-ink">
              Start shopping
            </Link>
          </div>
        )}
        <ul className="flex flex-col gap-3">
          {orders?.map((o) => (
            <li key={o.id}>
              <Link to={`/store/${store.slug}/account/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 hover:border-brand-ink">
                <div>
                  <p className="text-sm font-bold">
                    Order #{o.orderNumber} <span className="ml-2 font-normal text-text-secondary">{formatDate(o.createdAt)}</span>
                  </p>
                  <p className="mt-1 text-xs text-text-secondary">
                    {o.items.map((i) => `${i.quantity} x ${i.productTitleSnapshot}`).join(', ')}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <OrderStatusBadge status={o.status} />
                  <span className="text-sm font-bold">{formatMoney(o.total, o.currency)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        {orders && orders.length < total && (
          <Button variant="secondary" className="self-center" onClick={() => void showMore()} disabled={loadingMore}>
            {loadingMore ? 'Loading...' : `Show more orders (${total - orders.length} left)`}
          </Button>
        )}
      </section>

      <Addresses />

      <AccountDetails storeId={store.id} />
    </div>
  )
}
