import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { FRAME } from '../../components/frame/frame'
import { SiteFrame } from '../../components/frame/SiteFrame'
import { buttonStyles } from '../../components/ui/Button'
import { useAuth } from '../../context/AuthContext'
import { findGuide } from '../../lib/helpGuides'
import { usePageMeta } from '../../lib/pageMeta'
import { NotFoundPage } from '../ErrorPages'

/** **bold** for the words on the screen, [words](/address) for a link: all a guide needs. */
function rich(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i} className="font-semibold text-text">{part.slice(2, -2)}</strong>
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part)
    return link ? <Link key={i} to={link[2]} className="text-text underline underline-offset-4">{link[1]}</Link> : part
  })
}

export function GuidePage() {
  const guide = findGuide(useParams().guide)
  const { activeStore } = useAuth()
  usePageMeta(guide ? { title: `${guide.title} | ZYRO Help`, description: guide.steps.join(' ').replace(/\*\*/g, '') } : null)
  if (!guide) return <NotFoundPage />

  return (
    <SiteFrame>
      <article className={`${FRAME} pb-24 pt-10 lg:pt-14`}>
        <h1 className="title max-w-4xl">{guide.title}</h1>
        <ol role="list" className="mt-10 max-w-3xl border-t border-border">
          {guide.steps.map((step, i) => (
            <li key={step} className="grid grid-cols-[3rem_minmax(0,1fr)] items-baseline border-b border-border py-5 sm:grid-cols-[5rem_minmax(0,1fr)]">
              <span aria-hidden="true" className="font-serif text-5xl leading-none text-accent-ink">{i + 1}</span>
              <p className="text-lg text-text-secondary">{rich(step)}</p>
            </li>
          ))}
        </ol>
        {/* Only for someone it would open for. */}
        {guide.open && activeStore?.role === 'owner' && (
          <Link to={guide.open.to} className={buttonStyles({ size: 'lg', className: 'mt-8' })}>{guide.open.label}</Link>
        )}
        {guide.notes && (
          <section aria-labelledby="notes" className="mt-12 max-w-3xl">
            <h2 id="notes" className="font-serif text-4xl leading-none tracking-tight">Good to know</h2>
            <ul className="mt-4 flex list-disc flex-col gap-2 pl-5 text-text-secondary">
              {guide.notes.map((note) => <li key={note}>{rich(note)}</li>)}
            </ul>
          </section>
        )}
        <p className="mt-12 text-text-secondary">
          Still stuck? <Link to="/contact" className="font-semibold text-text underline underline-offset-4">Write to us</Link>
        </p>
      </article>
    </SiteFrame>
  )
}
