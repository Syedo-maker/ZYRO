import type { ReactNode } from 'react'

/**
 * What a shop gets, on every plan: only things that are built and switched on, shown with pictures of the
 * real screens (public/landing/, taken from the demo shop by e2e/shots/brand-assets.mjs; retake them when
 * those screens change).
 */
const DARK = 'border border-border bg-surface'

function Card({ title, body, look, children }: { title: string; body: string; look: string; children?: ReactNode }) {
  return (
    <li className={`rise flex flex-col justify-between gap-8 overflow-hidden rounded-3xl ${look}`}>
      <div className={children ? 'p-7 pb-0 sm:p-9 sm:pb-0' : 'flex flex-1 flex-col justify-between gap-6 p-7 sm:p-9'}>
        <h3 className="font-serif text-5xl leading-[0.95] tracking-tight">{title}</h3>
        <p className={`max-w-sm text-lg ${children ? 'mt-4' : ''}`}>{body}</p>
      </div>
      {children}
    </li>
  )
}

export function FeatureGrid() {
  return (
    <section id="features" className="relative scroll-mt-16 py-20 [overflow-x:clip] lg:py-32">
      <div aria-hidden="true" className="pointer-events-none absolute -left-60 top-80 h-[44rem] w-[44rem] rounded-full bg-landing-cobalt/30 blur-[150px]" />
      <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="rise font-serif text-h1 font-normal tracking-tight">
          Run the whole shop <em className="italic text-accent-ink">in one place.</em>
        </h2>
        <ul role="list" className="mt-12 grid gap-5 lg:grid-cols-4">
          <Card title="Reports" body="Sales by day, best sellers, and online against in-store." look={`${DARK} lg:col-span-4`}>
            <picture>
              <source media="(max-width: 639px)" srcSet="/landing/home-phone.webp" width={780} height={1560} />
              <img
                src="/landing/home.webp"
                alt="The ZYRO dashboard: sales for the last 30 days, payments to check and orders to ship."
                width={2560}
                height={1440}
                loading="lazy"
                className="ml-7 h-auto w-[calc(100%-1.75rem)] rounded-tl-2xl border-l border-t border-border sm:ml-9 sm:w-[calc(100%-2.25rem)]"
              />
            </picture>
          </Card>
          <Card title="Online shop" body="Your own link, theme and categories. Shoppers buy without an account." look="brand-block lg:col-span-2">
            <img src="/landing/shop.webp" alt="" width={780} height={1560} loading="lazy" className="mx-auto -mb-44 h-auto w-64 rounded-[2rem] border-[6px] border-on-accent sm:w-72" />
          </Card>
          <Card title="Counter sales" body="Sell in person from the same stock, on a phone or tablet." look={`${DARK} lg:col-span-2`}>
            <img src="/landing/register.webp" alt="" width={2560} height={1600} loading="lazy" className="ml-7 h-[25rem] w-auto max-w-none self-start rounded-tl-2xl border-l border-t border-border sm:ml-9" />
          </Card>
          <Card title="Orders and shipping" body="Delivery areas, rates, tracking, refunds and returns." look="bg-text text-bg lg:col-span-2 lg:row-span-2">
            <img src="/landing/tracking.webp" alt="" width={860} height={1240} loading="lazy" className="mx-auto -mb-24 h-auto w-72 rounded-[2rem] border-[6px] border-bg sm:w-80" />
          </Card>
          <Card title="Payments" body="Cash on delivery and bank transfer. You confirm every payment." look={`${DARK} min-h-60 lg:col-span-2`} />
          <Card title="Staff accounts" body="Give each person only the access they need." look={`${DARK} min-h-60 lg:col-span-2`} />
        </ul>
      </div>
    </section>
  )
}
