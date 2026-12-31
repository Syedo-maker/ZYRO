import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../../components/page/PageHeader'
import { useAuth } from '../../context/AuthContext'
import { can } from '../../lib/permissions'
import { GrowthTipCard } from './GrowthTipCard'
import { MarketTrendsCard } from './MarketTrendsCard'
import { NeedsPermission } from './NeedsPermission'
import { ProductScoutPanel } from './ProductScoutPanel'

function TrendsContent() {
  const navigate = useNavigate()
  const { activeStore } = useAuth()
  if (!activeStore) return <p className="text-text-secondary">No store found for this account yet.</p>
  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <PageHeader title="Trends" />
      {can(activeStore, 'analytics_read') && <GrowthTipCard storeId={activeStore.id} isOwner={activeStore.role === 'owner'} />}
      <ProductScoutPanel onAdd={(scoutPrefill) => navigate('/admin/products/new', { state: { scoutPrefill } })} />
      {can(activeStore, 'analytics_read') && <MarketTrendsCard storeId={activeStore.id} />}
    </div>
  )
}

/** What is selling across ZYRO and what people search for: ideas for what to stock next. */
export function TrendsPage() {
  return (
    <NeedsPermission permission="products_write" title="Trends" what="Trends need the Products permission">
      <TrendsContent />
    </NeedsPermission>
  )
}
