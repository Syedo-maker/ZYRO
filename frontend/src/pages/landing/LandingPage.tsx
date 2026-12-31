import { usePageMeta } from '../../lib/pageMeta'
import { LandingNav } from './LandingNav'
import { Hero } from './Hero'
import { Bands } from './Bands'
import { FeatureGrid } from './FeatureGrid'
import { HowItWorks } from './HowItWorks'
import { PricingSection } from './PricingSection'
import { StoreDirectoryPreview } from './StoreDirectoryPreview'
import { FaqAccordion } from './FaqAccordion'
import { FinalCta } from './FinalCta'
import { LandingFooter } from './LandingFooter'

/**
 * The front door at "/", for everyone, signed in or not. One message (open a shop, free), one action,
 * and the real product answering in the first screen. A signed-in visitor gets one button in the
 * navigation to where they belong instead of "Log in" (LandingNav.tsx).
 */
const TITLE = 'ZYRO: open your online shop for free'
const DESCRIPTION =
  'Open a free online shop in Pakistan. ZYRO writes your product titles and descriptions from what shoppers search for. Cash on delivery, counter sales and reports included. No card needed.'

const LANDING_META = { title: TITLE, description: DESCRIPTION, type: 'website', image: '/og-image.png' } as const

export function LandingPage() {
  usePageMeta(LANDING_META)

  return (
    <div className="min-h-screen bg-bg font-sans">
      {/* Skip link: a keyboard user should not have to tab the whole nav. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-control focus:bg-bg focus:px-4 focus:py-2 focus:font-semibold focus:text-text"
      >
        Skip to content
      </a>

      <LandingNav />
      <main id="main">
        <Hero />
        <Bands />
        <FeatureGrid />
        <HowItWorks />
        <PricingSection />
        <StoreDirectoryPreview />
        <FaqAccordion />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  )
}
