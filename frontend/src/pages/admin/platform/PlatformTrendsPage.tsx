import { PageHeader } from '../../../components/page/PageHeader'
import { TrendScoutPanel } from '../TrendScoutPanel'
import { PlatformOnly } from './PlatformOnly'

/** The market reports shops see under Trends: write them now, or feed them a Google Trends file. */
export function PlatformTrendsPage() {
  return (
    <PlatformOnly>
      <div className="flex flex-col gap-5">
        <PageHeader title="Market trends" />
        <TrendScoutPanel />
      </div>
    </PlatformOnly>
  )
}
