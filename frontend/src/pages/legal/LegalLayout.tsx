import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FRAME } from '../../components/frame/frame'
import { SiteFrame } from '../../components/frame/SiteFrame'
import { LEGAL } from '../../lib/legal'

/**
 * The frame for the Terms of Service and the Privacy Policy: plain text, set to be read, with every
 * section reachable from a list at the top. Written for the people they bind, so in plain words.
 */
export function LegalLayout({ title, intro, sections }: { title: string; intro: ReactNode; sections: { id: string; heading: string; body: ReactNode }[] }) {
  return (
    <SiteFrame>
      <div className={`${FRAME} pb-20 pt-10 lg:pt-14`}>
        <div className="grid items-start gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,46rem)_18rem] lg:justify-between">
        <div className="min-w-0">
        <h1 className="title">{title}</h1>
        <p className="mt-2 text-sm text-text-muted">Last updated {LEGAL.updated}</p>
        {!LEGAL.reviewedByLawyer && (
          <p role="note" className="mt-4 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-text">
            <strong>Template.</strong> This page is a starting point written in plain words and has not yet been reviewed by a lawyer. It will be
            reviewed before ZYRO opens to the public.
          </p>
        )}
        <div className="mt-6 space-y-4 text-base leading-relaxed text-text-secondary">{intro}</div>
        </div>
        <nav aria-label="On this page" className="rounded-2xl border border-border bg-surface p-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <h2 className="text-sm font-semibold">On this page</h2>
          <ol className="mt-3 grid gap-1.5 text-sm">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="inline-block py-1 text-text-secondary underline-offset-4 hover:text-text hover:underline">
                  {i + 1}. {s.heading}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="min-w-0">
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="mt-10 scroll-mt-24 first:mt-0">
            <h2 id={`${s.id}-h`} className="font-serif text-4xl leading-none tracking-tight">
              {i + 1}. {s.heading}
            </h2>
            <div className="mt-3 space-y-3 text-base leading-relaxed text-text-secondary [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-text">{s.body}</div>
          </section>
        ))}

        <p className="mt-12 border-t border-border pt-6 text-sm text-text-muted">
          Questions about this page? <Link to="/contact" className="underline underline-offset-4 hover:text-text">Write to us</Link>
        </p>
        </div>
        </div>
      </div>
    </SiteFrame>
  )
}
