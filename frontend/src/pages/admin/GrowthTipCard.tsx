import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Panel } from '../../components/page/PageHeader'
import { rowActionStyles } from '../../components/ui/Button'
import { useToast } from '../../components/ui/useToast'
import { useAuth } from '../../context/AuthContext'
import { advisorApi, type GrowthTip } from '../../lib/advisorApi'
import { errorMessage } from '../../lib/ordersApi'
import { can, MAY_STOCK } from '../../lib/permissions'

type Shop = NonNullable<ReturnType<typeof useAuth>['activeStore']>

/** The one thing to do about a tip: the first of its topics this person can act on (backend advisor.rules.ts). */
function actionOf(tip: GrowthTip, shop: Shop): { text: string; to: string } | null {
  const owner = shop.role === 'owner'
  for (const { key } of tip.topics) {
    if (key === 'best_seller_low_stock' && can(shop, MAY_STOCK)) return { text: 'Update stock', to: '/admin/stock' }
    if (key === 'festival' && can(shop, 'products_write')) return { text: 'See what sells', to: '/admin/trends' }
    if (['sales_down', 'slow_movers', 'abandoned_carts'].includes(key) && can(shop, 'discounts_write')) return { text: 'Create a discount', to: '/admin/marketing' }
    if (['ai_quota_high', 'near_product_limit'].includes(key) && owner) return { text: 'See plans', to: '/admin/billing' }
    if (key === 'sales_up') return { text: 'See reports', to: '/admin/reports' }
  }
  return null
}

/** This week's tip on Home, written from the shop's own totals every Monday. Not there when there is none; the owner turns tips off in Settings. */
export function GrowthTipCard({ shop }: { shop: Shop }) {
  const toast = useToast()
  const [tip, setTip] = useState<GrowthTip | null>(null)

  useEffect(() => {
    let current = true
    // Without its tip Home is still complete.
    advisorApi.get(shop.id).then((s) => current && setTip(s.enabled ? s.tip : null), () => undefined)
    return () => {
      current = false
    }
  }, [shop.id])

  if (!tip) return null
  const action = actionOf(tip, shop)
  async function hide() {
    const was = tip!
    setTip(null)
    try {
      await advisorApi.dismiss(shop.id, was.id)
    } catch (e) {
      setTip(was)
      toast.error(errorMessage(e))
    }
  }
  return (
    <Panel title="Tip of the week" action={<button type="button" onClick={() => void hide()} className={rowActionStyles()}>Hide</button>}>
      <p className="text-sm leading-relaxed">{tip.message}</p>
      {action && <Link to={action.to} className="mt-3 inline-flex min-h-8 items-center text-sm font-medium underline underline-offset-4 hover:no-underline">{action.text}</Link>}
    </Panel>
  )
}
