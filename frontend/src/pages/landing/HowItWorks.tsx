const STEPS = [
  { title: 'Name your shop', body: 'Sign up with an email and choose your currency.' },
  { title: 'Add a product', body: 'Upload a photo, pick a suggested listing and set the price.' },
  { title: 'Share your link', body: 'Post it on WhatsApp or Instagram and take orders.' },
]

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-16 py-20 lg:py-32">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="rise font-serif text-h1 font-normal tracking-tight">
          Open in <em className="italic text-accent-ink">three steps.</em>
        </h2>
        <ol role="list" className="mt-10 grid gap-10 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="rise border-t border-border pt-4">
              <span aria-hidden="true" className="block font-serif text-[8rem] leading-[0.9] text-accent-ink lg:text-[11rem]">{i + 1}</span>
              <h3 className="mt-6 font-serif text-4xl leading-none tracking-tight">{step.title}</h3>
              <p className="mt-3 max-w-sm text-text-secondary">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
