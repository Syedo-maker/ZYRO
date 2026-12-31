const STEPS = [
  { title: 'Name your shop', body: 'Sign up with an email and choose your currency.' },
  { title: 'Add a product', body: 'Upload a photo, pick a suggested listing and set the price.' },
  { title: 'Share your link', body: 'Post it on WhatsApp or Instagram and take orders.' },
]

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-16 py-16 lg:py-24">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <h2 className="font-serif text-h1 font-normal tracking-tight">Open in three steps</h2>
        <ol role="list" className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex gap-4">
              <span aria-hidden="true" className="text-3xl font-bold leading-none text-text-muted">{i + 1}</span>
              <div>
                <h3 className="text-base font-semibold">{step.title}</h3>
                <p className="mt-1 text-text-secondary">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
