import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { useAuth } from '../../context/AuthContext'
import { canStartStore } from '../../lib/navigation'

/** The last thing on the page: one lime wall and one button. Left out for someone who already has a shop. */
export function FinalCta() {
  const { isLoading, isAuthenticated, user, stores } = useAuth()
  if (isLoading || !canStartStore(isAuthenticated ? user : null, stores)) return null
  return (
    <section className="brand-block">
      <div className="mx-auto flex w-full max-w-7xl flex-col items-start gap-10 px-4 py-24 sm:px-6 lg:px-8 lg:py-40">
        <h2 className="rise font-serif text-display font-normal tracking-[-0.03em]">
          Your shop could be online <em className="italic">tonight.</em>
        </h2>
        <Link to="/register" className={buttonStyles({ className: 'h-16 px-10 text-lg font-bold' })}>
          Open your shop
          <ArrowRight aria-hidden="true" className="h-5 w-5" strokeWidth={2.25} />
        </Link>
      </div>
    </section>
  )
}
