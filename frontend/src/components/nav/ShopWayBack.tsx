import { Fragment } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { shopBack } from '../../lib/routeMap'
import { BackLink } from './BackLink'

/** A step of the trail: every product, then the product's category. */
export interface TrailStep { label: string; to: string }

/**
 * The line above a shop page, drawn once by the shop's frame and only where it helps: a back button on checkout,
 * on one order and on a product opened from a list (the route map), and on a product where it belongs in
 * the shop. Everywhere else the header already leads home, so there is nothing here.
 */
export function ShopWayBack({ trail = [] }: { trail?: TrailStep[] }) {
  const { pathname, state } = useLocation()
  const back = shopBack(pathname, (state as { list?: string } | null)?.list)
  if (!back && trail.length === 0) return null
  return (
    <div className="mb-6 flex min-w-0 items-center gap-5 print:hidden">
      {back && <BackLink to={back.to} label={back.label} />}
      {trail.length > 0 && (
        <nav aria-label="Breadcrumb" className={`min-w-0 items-center gap-2 text-sm text-text-secondary ${back ? 'hidden md:flex' : 'flex'}`}>
          {trail.map((step, i) => (
            <Fragment key={step.to}>
              {i > 0 && <span aria-hidden="true">/</span>}
              <Link to={step.to} className="inline-flex min-h-11 min-w-0 items-center hover:text-text"><span className="truncate">{step.label}</span></Link>
            </Fragment>
          ))}
        </nav>
      )}
    </div>
  )
}
