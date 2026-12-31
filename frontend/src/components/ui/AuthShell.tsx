import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ThemeToggle } from './ThemeToggle'
import { Wordmark } from './Wordmark'
import { BackLink } from '../nav/BackLink'

/**
 * The frame every sign-in and sign-up page shares (the owner's, the register's): the black page with
 * one card and the wordmark at the top of it, so signing in looks the same wherever it happens.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-bg px-4 pb-10 pt-20">
      <BackLink to="/" label="Back to the home page" className="absolute left-4 top-4" />
      <ThemeToggle className="absolute right-4 top-4" />
      <div className="relative flex w-full max-w-md flex-col gap-6 rounded-2xl border border-border bg-surface p-6 sm:p-8">
        {/* The logo goes to the landing page: the sign-in pages are for people not signed in yet. */}
        <Link to="/" aria-label="ZYRO home" className="inline-flex min-h-11 items-center self-start rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <Wordmark className="text-2xl text-text" />
        </Link>
        {children}
      </div>
    </div>
  )
}

/** The page's heading, in the display serif. */
export const AUTH_TITLE = 'font-serif text-h2 font-normal italic leading-tight'
/** A link inside the card ("Create one", "Log in"). */
export const AUTH_LINK = 'font-semibold text-brand-ink underline-offset-4 hover:underline'
