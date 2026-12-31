import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Wordmark } from './Wordmark'
import { BackLink } from '../nav/BackLink'

/**
 * The frame every sign-in and sign-up page shares (the owner's, the register's): the form on the page
 * itself, and beside it on a wide screen one lime block with the brand in it.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-bg lg:grid lg:grid-cols-2">
      <div className="relative flex min-h-screen items-center justify-center px-4 pb-10 pt-20 sm:px-8">
        <BackLink to="/" label="Back to the home page" className="absolute left-4 top-4 sm:left-8" />
        <div className="flex w-full max-w-md flex-col gap-6">
          {/* The logo goes to the landing page: the sign-in pages are for people not signed in yet. */}
          <Link to="/" aria-label="ZYRO home" className="inline-flex min-h-11 items-center self-start rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            <Wordmark className="text-2xl text-text" />
          </Link>
          {children}
        </div>
      </div>
      {/* The brand, large, on a wide screen. Decoration: nothing here is needed to sign in. */}
      <div aria-hidden="true" className="hidden p-3 lg:block">
        <div className="brand-block sticky top-3 flex h-[calc(100vh-1.5rem)] select-none flex-col justify-between overflow-hidden rounded-3xl p-10 [container-type:inline-size]">
          <p className="font-serif text-[17cqw] leading-[0.86] tracking-tight">
            Open for <em>business.</em>
          </p>
          <Wordmark className="-mb-[9cqw] -ml-[2cqw] text-[33cqw] leading-none" />
        </div>
      </div>
    </div>
  )
}

/** The page's heading. */
export const AUTH_TITLE = 'title'
/** A link inside the card ("Create one", "Log in"). */
export const AUTH_LINK = 'font-semibold text-brand-ink underline-offset-4 hover:underline'
