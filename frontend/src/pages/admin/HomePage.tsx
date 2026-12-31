import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Banknote, ChevronRight, MailCheck, PackagePlus, Receipt, Truck, Undo2, type LucideIcon } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { PageHeader, Panel } from '../../components/page/PageHeader'
import { SalesByDayChart } from '../../components/charts/SalesByDayChart'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { can, MAY_STOCK } from '../../lib/permissions'
import { useStoreSetup } from '../../lib/setupApi'
import { salesWindows } from '../../lib/salesPeriod'
import { analyticsApi } from '../../lib/shopApi'
import { todoApi, type StoreToDo } from '../../lib/todoApi'
import type { AnalyticsSummary } from '../../types/shop'
import { GrowthTipCard } from './GrowthTipCard'
import { NeedsPermission } from './NeedsPermission'
import { SetupGuide } from './SetupGuide'

const DAYS = 30
const LINK = 'text-sm font-medium underline underline-offset-4 hover:no-underline'
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

interface Task {
  text: string
  to: string
  icon: LucideIcon
}

/** The merchant's open tasks, each a link to the page where it is done. Only what this person may do. */
function tasksOf(todo: StoreToDo, { orders, products, confirmEmail }: { orders: boolean; products: boolean; confirmEmail: boolean }): Task[] {
  return [
    confirmEmail && { text: 'Confirm your email', to: '/admin/account', icon: MailCheck },
    products && todo.products === 0 && { text: 'Add your first product', to: '/admin/products/new', icon: PackagePlus },
    orders && todo.transfersToCheck > 0 && { text: `Check ${count(todo.transfersToCheck, 'bank transfer', 'bank transfers')}`, to: '/admin/payments', icon: Receipt },
    orders && todo.toShip > 0 && { text: `Ship ${count(todo.toShip, 'order', 'orders')}`, to: '/admin/orders?status=to_ship', icon: Truck },
    orders && todo.returnsToAnswer > 0 && { text: `Answer ${count(todo.returnsToAnswer, 'return request', 'return requests')}`, to: '/admin/returns?status=requested', icon: Undo2 },
    orders && todo.cashToCollect > 0 && { text: `Record cash for ${count(todo.cashToCollect, 'delivery', 'deliveries')}`, to: '/admin/payments', icon: Banknote },
  ].filter((t): t is Task => Boolean(t))
}

function HomeContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const [todo, setTodo] = useState<StoreToDo | null>(null)
  const [sales, setSales] = useState<AnalyticsSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const isOwner = activeStore?.role === 'owner'
  const { setup, setSetup, error: setupError } = useStoreSetup(storeId, isOwner)

  useEffect(() => {
    if (!storeId) return
    let current = true
    const [from, to] = salesWindows(DAYS).current
    const failed = (e: unknown) => current && setError(errorMessage(e, 'Could not load your shop.'))
    todoApi.get(storeId).then((t) => current && setTodo(t)).catch(failed)
    analyticsApi.summary(storeId, from, to, -new Date().getTimezoneOffset()).then((s) => current && setSales(s)).catch(failed)
    return () => {
      current = false
    }
  }, [storeId, attempt])

  if (!activeStore) return <p className="text-text-secondary">No shop found for this account yet.</p>
  if (error) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Home" />
        <LoadError
          message={error}
          onRetry={() => {
            setError(null)
            setAttempt((n) => n + 1)
          }}
        />
      </div>
    )
  }

  const mayEdit = can(activeStore, 'products_write')
  // The page is drawn once, when it is known whether the shop is open.
  if (isOwner && !setup && !setupError) return <Spinner label="Loading your shop" />
  const closed = setup && !setup.open
  // While the shop is being set up, the guide has the steps; a list of nothing beside it would only distract.
  const quiet = closed && !sales?.totals.orders
  const tasks =
    todo &&
    tasksOf(todo, {
      orders: can(activeStore, 'orders_write'),
      products: mayEdit && !closed,
      confirmEmail: Boolean(setup?.open && setup.steps.some((s) => s.id === 'email' && !s.done)),
    })
  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <PageHeader title="Home" />

      {closed && <SetupGuide storeId={activeStore.id} setup={setup} onChange={setSetup} />}

      {!quiet && <div className="grid items-start gap-5 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-5 lg:col-start-3 lg:row-start-1">
      <Panel title="To do">
        {!tasks ? (
          <Spinner label="Loading your tasks" />
        ) : tasks.length === 0 ? (
          <p className="text-text-secondary">Nothing to do right now.</p>
        ) : (
          <ul role="list" className="-mx-5 -mb-5 border-t border-border">
            {tasks.map((t) => (
              <li key={t.text} className="border-b border-border last:border-0">
                <Link to={t.to} className="flex min-h-14 items-center gap-3 px-5 font-medium -outline-offset-2 hover:bg-subtle">
                  <t.icon aria-hidden="true" className="h-5 w-5 shrink-0 text-text-secondary" strokeWidth={1.75} />
                  <span className="flex-1">{t.text}</span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

        <GrowthTipCard shop={activeStore} />

        <Panel title="Running out" action={can(activeStore, MAY_STOCK) && <Link to="/admin/stock" className={LINK}>See stock</Link>}>
          {!todo ? (
            <Spinner label="Loading your stock" />
          ) : todo.lowStock.total === 0 ? (
            <p className="text-text-secondary">{todo.products === 0 ? 'No products yet.' : 'Every product has enough stock.'}</p>
          ) : (
            <>
              <ul role="list" className={`-mx-5 border-t border-border text-sm ${todo.lowStock.total > todo.lowStock.items.length ? '' : '-mb-5 [&>li:last-child]:border-0'}`}>
                {todo.lowStock.items.map((i) => {
                  const row = (
                    <>
                      <span className="min-w-0 flex-1 truncate">{i.title}</span>
                      <span className={`shrink-0 tabular-nums ${i.quantity <= 0 ? 'font-medium text-danger' : 'text-text-secondary'}`}>
                        {i.quantity <= 0 ? 'Sold out' : `${i.quantity} left`}
                      </span>
                    </>
                  )
                  const box = 'flex min-h-12 items-center gap-3 px-5'
                  return (
                    <li key={i.variantId} className="border-b border-border">
                      {mayEdit ? (
                        <Link to={`/admin/products/${i.productId}/edit`} className={`${box} -outline-offset-2 hover:bg-subtle`}>
                          {row}
                          <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
                        </Link>
                      ) : (
                        <span className={box}>{row}</span>
                      )}
                    </li>
                  )
                })}
              </ul>
              {todo.lowStock.total > todo.lowStock.items.length && (
                <p className="mt-4 text-sm text-text-secondary">And {todo.lowStock.total - todo.lowStock.items.length} more.</p>
              )}
            </>
          )}
        </Panel>
      </div>

        <Panel brand={!closed} title={`Sales, last ${DAYS} days`} className="sm:p-8 lg:col-span-2 lg:col-start-1 lg:row-start-1" action={<Link to="/admin/reports" className={LINK}>See reports</Link>}>
          {!sales ? (
            <Spinner label="Loading your sales" />
          ) : sales.totals.orders === 0 ? (
            <p className="text-text-secondary">No sales yet.</p>
          ) : (
            <>
              <p className="mb-8 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="font-serif text-figure tracking-tight">{formatMoney(sales.totals.netSales, sales.currency)}</span>
                <span className="text-text-secondary">from {count(sales.totals.orders, 'order', 'orders')}{sales.totals.refunds.total > 0 && `, after ${formatMoney(sales.totals.refunds.total, sales.currency)} refunded`}</span>
              </p>
              <SalesByDayChart daily={sales.daily} currency={sales.currency} />
            </>
          )}
        </Panel>
      </div>}
    </div>
  )
}

/** The first page a merchant sees: what needs doing, then how sales are going. */
export function HomePage() {
  return (
    <NeedsPermission permission="analytics_read" title="Home" what="Home needs the Analytics permission">
      <HomeContent />
    </NeedsPermission>
  )
}
