import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { TrendingDemo } from './TrendingDemo'

/**
 * The first screen: what this is, one action, and the real product working beside it. The demo is live rather than a picture, so the page never claims something it cannot do in front
 * of the visitor.
 *
 * This is the one place all three brand colours meet: Midnight Black for the page, Electric Cobalt
 * behind the demo, Acid Lime for the action and the highlighted phrase.
 */
export function Hero() {
  return (
    <section className="relative overflow-hidden bg-bg">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -right-40 -top-40 h-[42rem] w-[42rem] rounded-full bg-landing-cobalt/35 blur-[140px]" />
        <div className="absolute -bottom-48 -left-32 h-[30rem] w-[30rem] rounded-full bg-landing-cobalt-light/20 blur-[120px]" />
      </div>

      <div className="relative mx-auto grid w-full max-w-6xl items-start gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:px-8 lg:pb-24 lg:pt-16">
        <div className="flex flex-col items-start gap-6">
          <h1 className="text-balance font-serif text-display font-normal tracking-tight">
            Open your online shop <em className="italic text-accent-ink">for free</em>
          </h1>
          <p className="max-w-xl text-lg text-text-secondary">
            Name a product, and ZYRO writes the listing using the words shoppers in Pakistan search for.
          </p>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link to="/register" className={buttonStyles({ variant: 'accent', size: 'lg' })}>
              Start your store free
            </Link>
            <Link to="/shop" className={buttonStyles({ variant: 'secondary', size: 'lg' })}>
              Shop now
            </Link>
          </div>
          <p className="text-sm text-text-secondary">No card needed.</p>
        </div>
        <TrendingDemo />
      </div>
    </section>
  )
}
