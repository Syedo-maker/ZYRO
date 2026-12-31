import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'

/**
 * What a merchant asks before signing up, answered accurately. Where the honest answer is a
 * limitation, it says so. Built on `<details>`, so the keyboard and screen readers work by themselves.
 */
const QUESTIONS: { q: string; a: string }[] = [
  {
    q: 'Is it really free?',
    a: 'Yes. The free plan needs no card and does not end. You pay only when you need higher limits.',
  },
  {
    q: 'How do my customers pay?',
    a: 'Cash on delivery or bank transfer. For a transfer, the shopper sends a photo of the receipt and you confirm the payment. Card payments are not switched on yet.',
  },
  {
    q: 'Can I use my own domain?',
    a: 'Yes, on a plan that lists it above. Every shop also has its own ZYRO link.',
  },
  {
    q: 'Is my data safe?',
    a: 'Each shop’s data is kept apart from every other shop’s. Passwords are stored in a form nobody can read, and no card details are kept here.',
  },
  {
    q: 'What if I want to leave?',
    a: 'Download your products, orders and customers in one file, and delete your shop whenever you like.',
  },
]

export function FaqAccordion() {
  return (
    <section id="faq" className="scroll-mt-16 py-20 lg:py-24">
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
        <p className="text-text-secondary lg:col-start-2">
          More in <Link to="/help" className="font-semibold text-text underline underline-offset-4">Help</Link>
        </p>
      </div>
    </section>
  )
}
