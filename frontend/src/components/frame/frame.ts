/** The one width every header, footer and page shares, so their left and right edges line up on every page. */
export const FRAME = 'mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8'

/** A header's bar: the same height on ZYRO's pages, in every shop, and on the dashboard. */
export const BAR = `${FRAME} flex h-16 items-center gap-3 sm:gap-5`

/** A plain link in a header. The page being viewed is marked by weight and an underline, not by colour alone. */
export const headerLink = (current = false) =>
  `inline-flex min-h-11 items-center whitespace-nowrap rounded-control text-sm font-semibold underline-offset-8 ${
    current ? 'text-text underline decoration-2 decoration-accent-ink' : 'text-text-secondary hover:text-text'
  }`

/** A round icon button in a header (menu, account, cart). */
export const ICON_BUTTON = 'grid h-11 w-11 shrink-0 place-items-center rounded-full text-text hover:bg-subtle'
