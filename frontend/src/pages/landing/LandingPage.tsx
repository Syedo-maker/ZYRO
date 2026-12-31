import { SiteFrame } from '../../components/frame/SiteFrame'
import { usePageMeta } from '../../lib/pageMeta'
import { Hero } from './Hero'
import { Bands } from './Bands'
import { FeatureGrid } from './FeatureGrid'
import { HowItWorks } from './HowItWorks'
import { PricingSection } from './PricingSection'
import { StoreDirectoryPreview } from './StoreDirectoryPreview'
import { FaqAccordion } from './FaqAccordion'
import { FinalCta } from './FinalCta'

/**
 * The front door at "/", for everyone, signed in or not. One message (open a shop, free), one action,
 * and the real product answering in the first screen.
 */
const TITLE = 'ZYRO: open your online shop for free'
const DESCRIPTION =
  'Open a free online shop in Pakistan. ZYRO writes your product titles and descriptions from what shoppers search for. Cash on delivery, counter sales and reports included. No card needed.'

const LANDING_META = { title: TITLE, description: DESCRIPTION, type: 'website', image: '/og-image.png' } as const

export function LandingPage() {
  usePageMeta(LANDING_META)

  return (
    <SiteFrame>
      <Hero />
      <Bands />
      <FeatureGrid />
      <HowItWorks />
      <PricingSection />
      <StoreDirectoryPreview />
      <FaqAccordion />
      <FinalCta />
    </SiteFrame>
  )
}
