import { useEffect, useRef, useState, type FormEvent } from 'react'
import { buttonStyles } from '../../components/ui/Button'
import { demoApi, type DemoExample, type DemoResult } from '../../lib/demoApi'

/**
 * The hero's live demo: a visitor types a product, and sees the same suggestions a merchant gets
 * on the Add product form, built from the same keyword sources.
 *
 * Two things it is careful about.
 *
 * **It tells the truth about what it is showing.** The server says whether an answer was generated
 * just now, served from a previous identical question, or is one of the prepared examples because
 * the demo's daily budget is spent. That is shown, not hidden, because a visitor being quietly
 * handed a canned answer labelled "live" is the sort of thing this project does not do.
 *
 * **It shows keywords, never numbers.** The keyword ordering is driven by weights on the server
 * which are not search volumes; they are never sent here, so there is nothing to misread.
 */

export function TrendingDemo() {
  const [examples, setExamples] = useState<DemoExample[]>([])
  const [phrase, setPhrase] = useState('')
  const [result, setResult] = useState<DemoResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const liveRegion = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    demoApi
      .examples()
      .then((r) => setExamples(r.examples))
      .catch(() => setExamples([]))
  }, [])

  // The first example is loaded automatically, so a visitor sees the feature working before they
  // type anything. It is cached on the server, so it costs nothing.
  useEffect(() => {
    if (examples.length === 0 || result) return
    void ask(examples[0].phrase, examples[0].category)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examples])

  async function ask(nextPhrase: string, category?: string) {
    setPhrase(nextPhrase)
    setLoading(true)
    setError(null)
    try {
      const answer = await demoApi.suggest(nextPhrase, category)
      setResult(answer)
    } catch {
      setError('The demo could not be reached just now. Everything else on this page still works.')
    } finally {
      setLoading(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const typed = phrase.trim()
    if (typed.length < 2) return
    void ask(typed)
  }

  return (
    <section aria-labelledby="demo-heading" className="w-full rounded-3xl border border-border bg-surface p-5 shadow-lg sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="demo-heading" className="font-serif text-3xl leading-none tracking-tight">
          Try it now
        </h2>
        <span className="text-sm text-text-secondary">Trending in Pakistan</span>
      </div>
      <p className="mt-1 text-sm text-text-secondary">Type something you sell.</p>

      <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="demo-phrase" className="sr-only">
          A product you sell
        </label>
        <input
          id="demo-phrase"
          value={phrase}
          onChange={(e) => setPhrase(e.target.value)}
          maxLength={60}
          placeholder="lawn suit"
          className="h-11 min-h-11 shrink-0 rounded-control border border-border-input bg-bg px-3.5 text-sm text-text outline-none placeholder:text-text-muted focus-visible:border-brand-ink focus-visible:ring-4 focus-visible:ring-brand-ink/15 sm:flex-1"
        />
        <button
          type="submit"
          disabled={loading || phrase.trim().length < 2}
          className={buttonStyles({ variant: 'secondary' })}
        >
          {loading ? 'Thinking…' : 'Suggest'}
        </button>
      </form>

      {examples.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-text-muted">Or try:</span>
          {examples.slice(0, 4).map((ex) => (
            <button
              key={ex.phrase}
              type="button"
              onClick={() => void ask(ex.phrase, ex.category)}
              className="min-h-8 rounded-md bg-subtle px-2.5 text-xs font-medium text-text hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {ex.phrase}
            </button>
          ))}
        </div>
      )}

      {/* Announced to a screen reader when an answer arrives, since the cards appear silently. */}
      <p ref={liveRegion} aria-live="polite" className="sr-only">
        {loading ? 'Generating suggestions' : result ? `${result.suggestions.length} suggestions ready for ${result.phrase}` : ''}
      </p>

      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}

      {result && !error && (
        <div className="mt-4 flex flex-col gap-3">
          {result.keywords.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-text-muted">Popular searches:</span>
              {result.keywords.slice(0, 6).map((word) => (
                <span key={word} className="text-xs font-medium text-text">
                  {word}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-text-muted">
              We do not have trend data for this category yet, so these are written from the product name alone.
            </p>
          )}

          <ul role="list" className="divide-y divide-border border-t border-border">
            {result.suggestions.map((s, i) => (
              <li
                key={i}
                className="py-3"
              >
                <p className="font-display text-sm font-bold">{s.title}</p>
                <p className="mt-1 line-clamp-2 text-sm text-text-secondary">{s.description}</p>
                {s.keywordsUsed.length > 0 && (
                  <p className="mt-1 text-xs text-text-muted">Uses popular searches: {s.keywordsUsed.join(', ')}</p>
                )}
              </li>
            ))}
          </ul>

          {/* Honest about the source. A saved example is never dressed up as a fresh one, which is
              why `example` has its own line rather than falling through to "written just now". */}
          <p className="text-xs text-text-muted">
            {result.note
              ? result.note
              : result.origin === 'live'
                ? 'Written just now, from what people are really searching for.'
                : result.origin === 'cached'
                  ? 'Written earlier for the same product.'
                  : 'A prepared example, written by the same AI. Type your own product above to see it work live.'}
          </p>
        </div>
      )}
    </section>
  )
}
