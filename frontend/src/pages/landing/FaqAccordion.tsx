import { Plus } from 'lucide-react'
import { Reveal } from './Reveal'

/**
 * The questions a merchant actually asks before signing up, answered accurately rather than
 * promotionally. Where the honest answer is a limitation, it says so.
 *
 * Built on `<details>` and `<summary>`: keyboard operation, screen-reader semantics and open/close
 * state all come from the browser, which is more robust than re-implementing a disclosure with
 * div elements and ARIA.
 */
const QUESTIONS: { q: string; a: string }[] = [
  {
    q: 'Is it really free?',
    a: 'Yes. The free plan has no card, no trial period and no expiry. It allows 50 products, two staff accounts, 30 days of reports and a monthly allowance of AI generations. You only pay if you outgrow those limits.',
  },
  {
    q: 'How do the trending suggestions actually work?',
    a: 'When you name a product, we look up the popular search words for that category from three real sources: words from products selling well across ZYRO shops, Google Trends data a platform administrator has imported, and what shoppers type into ZYRO search boxes. The AI is given that list and asked to write titles and descriptions around the fitting ones. Each suggestion then shows which of those words it genuinely contains, checked on our server rather than taken from the AI.',
  },
  {
    q: 'Can one shop see another shop’s data through this?',
    a: 'No. A search word is only ever used once at least five different shops have seen it, and the suggestions are built from that pooled list, never from one shop’s own figures. Your products, sales and customers are never shown to anyone else, and no shop is ever named.',
  },
  {
    q: 'What is the AI quota, and what happens when it runs out?',
    a: 'Each plan includes a number of AI generations and shop assistant messages per month. Asking for a set of suggestions costs one generation, however many suggestions you read. When the allowance runs out the shop carries on working normally, you simply write listings yourself until the month resets, or buy a one-off top-up pack. Nothing is charged automatically and nothing stops selling.',
  },
  {
    q: 'Do you support cash on delivery?',
    a: 'Yes. You can take cash on delivery and bank transfers, and card payments too once they are switched on. For a transfer, the shopper sends a photo of the receipt and the AI reads it to help you check it, but you confirm every payment yourself. Cash-on-delivery orders get a risk assessment you can act on or ignore.',
  },
  {
    q: 'Can I use my own domain name?',
    a: 'Not yet, honestly. The Business plan reserves a custom domain and you can save one, but serving your shop on it is still being built. Until then every shop runs on its own ZYRO link, which works perfectly well for sharing.',
  },
  {
    q: 'Does it work on a phone?',
    a: 'Yes, both sides. You can run your shop from a phone, and your customers can buy from one. The counter-sales screen is built for a phone or tablet too, so you do not need a till.',
  },
  {
    q: 'Is my data safe?',
    a: 'Each shop is isolated at the database layer rather than by convention, card payments are not switched on yet, so no card details are stored here, and passwords are hashed so nobody here can read them. We store what the shop needs to run and nothing else.',
  },
]

export function FaqAccordion() {
  return (
    <section id="faq" className="bg-bg py-16 lg:py-24">
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 lg:px-8">
        <Reveal>
          <h2 className="font-serif text-h1 font-normal tracking-tight text-text">Questions, answered <em className="italic text-accent-ink">straight</em></h2>
        </Reveal>

        <div className="mt-9 flex flex-col gap-3">
          {QUESTIONS.map((item, i) => (
            <Reveal key={item.q} delayMs={Math.min(i, 4) * 60}>
              <details className="group rounded-2xl border border-border bg-surface px-5 py-4 transition-colors duration-200 open:border-accent-ink/40">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-base font-bold text-text focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
                  {item.q}
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border text-accent-ink transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none">
                    <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-text-secondary">{item.a}</p>
              </details>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
