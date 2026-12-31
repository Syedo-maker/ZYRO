import { Plus } from 'lucide-react'

/**
 * What a merchant asks before signing up, answered accurately. Where the honest answer is a
 * limitation, it says so. Built on `<details>`, so the keyboard and screen readers work by themselves.
 */
const QUESTIONS: { q: string; a: string }[] = [
  {
    q: 'Is it really free?',
    a: 'Yes. The free plan needs no card and does not expire. It has limits on products, staff accounts, reports and AI use, shown in the pricing above. You pay only if you need more.',
  },
  {
    q: 'Where do the search words come from?',
    a: 'From three sources: products selling well across ZYRO shops, Google Trends data, and what shoppers type into ZYRO search boxes. A word is used only after at least five shops have seen it, so no shop’s own figures are ever shown.',
  },
  {
    q: 'What happens when I use up the AI allowance?',
    a: 'Your shop keeps working and you write listings yourself until the month resets. You can also buy a one-off pack. Nothing is charged automatically.',
  },
  {
    q: 'How do my customers pay?',
    a: 'Cash on delivery or bank transfer. For a transfer, the shopper sends a photo of the receipt and you confirm the payment. Card payments are not switched on yet.',
  },
  {
    q: 'Can I use my own domain name?',
    a: 'Not yet. Every shop has its own ZYRO link.',
  },
  {
    q: 'Is my data safe?',
    a: 'Each shop’s data is kept separate from every other shop’s, passwords are stored in a form nobody can read, and no card details are kept here.',
  },
]

export function FaqAccordion() {
  return (
    <section id="faq" className="scroll-mt-16 py-20 lg:py-32">
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:px-8">
        <h2 className="rise font-serif text-h1 font-normal tracking-tight">Questions, <em className="italic text-accent-ink">answered.</em></h2>
        <div className="divide-y divide-border border-y border-border">
          {QUESTIONS.map((item) => (
            <details key={item.q} className="group">
              <summary className="flex min-h-16 list-none items-center justify-between gap-4 py-4 text-lg font-semibold hover:underline [&::-webkit-details-marker]:hidden">
                {item.q}
                <Plus aria-hidden="true" className="h-6 w-6 shrink-0 text-accent-ink group-open:rotate-45" strokeWidth={2} />
              </summary>
              <p className="max-w-prose pb-5 text-text-secondary">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
