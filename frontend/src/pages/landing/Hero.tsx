import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { useAuth } from '../../context/AuthContext'
import { canStartStore, homeLabel, homePath } from '../../lib/navigation'
import { TrendingDemo } from './TrendingDemo'

/**
 * The first screen: what this is, as large as the screen allows, one action, and the real product
 * working beside it. The demo is live rather than a picture, so the page never claims something it
 * cannot do in front of the visitor.
 *
 * This is the one place all three brand colours meet: Midnight Black for the page, Electric Cobalt
 * lighting it from behind, Acid Lime for the action and the promise.
 */
export function Hero() {
  const { isLoading, isAuthenticated, user, stores, activeStore } = useAuth()
  // Someone who already has a shop is taken to it instead of being asked to open one. Until we know, the button keeps its place unseen.
  const home = homePath(user, stores, activeStore)
  const start = canStartStore(isAuthenticated ? user : null, stores)
  return (
    <section className="relative bg-bg [overflow:clip]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -right-40 -top-40 h-[46rem] w-[46rem] rounded-full bg-landing-cobalt/45 blur-[140px]" />
        <div className="absolute -bottom-48 -left-32 h-[30rem] w-[30rem] rounded-full bg-landing-cobalt-light/25 blur-[120px]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,color-mix(in_srgb,var(--color-text)_7%,transparent)_1px,transparent_1px),linear-gradient(to_bottom,color-mix(in_srgb,var(--color-text)_7%,transparent)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_at_70%_40%,black,transparent_75%)]" />
      </div>

      <div className="relative mx-auto w-full max-w-7xl px-4 pb-24 pt-10 sm:px-6 lg:px-8 lg:pb-36 lg:pt-14">
        <h1 className="motion-safe:animate-fade-up font-serif text-display font-normal tracking-[-0.03em]">
          Open your online shop <em className="italic text-accent-ink lg:block">for free.</em>
        </h1>
        <div className="mt-8 grid items-start gap-12 lg:grid-cols-2 lg:gap-16">
          <div className="flex flex-col items-start gap-7 motion-safe:animate-fade-up [animation-delay:120ms]">
            <p className="max-w-md text-lg text-text-secondary sm:text-xl">
              Name a product, and ZYRO writes the listing using the words shoppers in Pakistan search for.
            </p>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Link to={start ? '/register' : home} className={buttonStyles({ variant: 'accent', className: `h-14 px-8 text-base font-bold ${isLoading ? 'invisible' : ''}` })}>
                {start ? 'Start free' : homeLabel(home)}
                <ArrowRight aria-hidden="true" className="h-5 w-5" strokeWidth={2.25} />
              </Link>
              <Link to="/shop" className={buttonStyles({ variant: 'secondary', className: 'h-14 px-8 text-base' })}>
                Browse shops
              </Link>
            </div>
            {start && <p className="text-sm text-text-secondary">No card needed.</p>}
          </div>
          {/* On a wide screen the demo climbs into the empty half of the headline's second line. */}
          <div className="motion-safe:animate-fade-up [animation-delay:240ms] lg:-mt-36">
            <TrendingDemo />
          </div>
        </div>
      </div>
    </section>
  )
}
