/**
 * What a shop gets, on every plan: only things that are built and switched on. A picture of the real
 * dashboard sits above the list (public/landing/, taken from the demo shop; retake it when Home changes).
 */
const ITEMS: { title: string; body: string }[] = [
  { title: 'Online shop', body: 'Your own link, theme and categories. Shoppers buy without an account.' },
  { title: 'Counter sales', body: 'Sell in person from the same stock, on a phone or tablet.' },
  { title: 'Payments', body: 'Cash on delivery and bank transfer. You confirm every payment.' },
  { title: 'Orders and shipping', body: 'Delivery areas, rates, tracking, refunds and returns.' },
  { title: 'Staff accounts', body: 'Give each person only the access they need.' },
  { title: 'Reports', body: 'Sales by day, best sellers, and online against in-store.' },
]

export function FeatureGrid() {
  return (
    <section id="features" className="scroll-mt-16 border-y border-border bg-surface py-16 lg:py-24">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <h2 className="font-serif text-h1 font-normal tracking-tight">Run the whole shop in one place</h2>
        <picture>
          <source media="(max-width: 639px)" srcSet="/landing/home-phone.webp" width={780} height={1280} />
          <img
            src="/landing/home.webp"
            alt="The ZYRO dashboard: orders to ship, payments to check, and sales for the last 30 days."
            width={2560}
            height={1520}
            loading="lazy"
            className="mx-auto mt-8 h-auto w-full max-w-sm rounded-2xl border border-border sm:max-w-none"
          />
        </picture>
        <ul role="list" className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {ITEMS.map((item) => (
            <li key={item.title}>
              <h3 className="text-base font-semibold">{item.title}</h3>
              <p className="mt-1 text-text-secondary">{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
