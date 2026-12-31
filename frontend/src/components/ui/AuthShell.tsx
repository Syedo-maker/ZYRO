import type { ReactNode } from 'react'
import { SiteFrame } from '../frame/SiteFrame'
import { Wordmark } from './Wordmark'

/**
 * The frame every sign-in and sign-up page shares (the owner's, the register's): ZYRO's header, the form,
 * and beside it on a wide screen one lime block with the brand in it. No footer: the form is the page.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <SiteFrame footer={false}>
      <div className="mx-auto grid w-full max-w-7xl lg:min-h-[calc(100vh-4rem)] lg:grid-cols-2 lg:gap-12 lg:px-8">
        <div className="px-4 pb-16 pt-10 sm:px-6 lg:px-0 lg:pt-20">
          <div className="flex w-full max-w-md flex-col gap-6 max-lg:mx-auto">{children}</div>
        </div>
        {/* The brand, large, on a wide screen. Decoration: nothing here is needed to log in. */}
        <div aria-hidden="true" className="hidden py-6 lg:block">
          <div className="brand-block sticky top-22 flex h-[calc(100vh-7rem)] select-none flex-col justify-between overflow-hidden rounded-3xl p-10 [container-type:inline-size]">
            <p className="font-serif text-[17cqw] leading-[0.86] tracking-tight">
              Open for <em>business.</em>
            </p>
            <Wordmark className="-mb-[9cqw] -ml-[2cqw] text-[33cqw] leading-none" />
          </div>
        </div>
      </div>
    </SiteFrame>
  )
}

/** The page's heading. */
export const AUTH_TITLE = 'title'
/** A link inside the card ("Create one", "Log in"). */
export const AUTH_LINK = 'font-semibold text-brand-ink underline-offset-4 hover:underline'
