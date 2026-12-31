import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Link, matchPath, useLocation } from 'react-router-dom'
import { SiteFrame } from '../components/frame/SiteFrame'
import { buttonStyles } from '../components/ui/Button'
import { Wordmark } from '../components/ui/Wordmark'
import { useAuth } from '../context/AuthContext'
import { reportError } from '../lib/errorReports'
import { homeLabel, homePath } from '../lib/navigation'

/**
 * The 404 page and the general error page (B2). Both send the visitor back to the right home: inside a
 * shop, that shop's home; inside the register, the register; a signed-in owner or staff member, their
 * dashboard (or the shop directory for a shopper); anyone else, the landing page. Neither ever shows a
 * technical detail: the error itself goes to the browser console and to ZYRO's error reports (lib/errorReports.ts).
 */

function useHome(): { to: string; label: string } {
  const { pathname } = useLocation()
  const { isAuthenticated, stores, activeStore, user } = useAuth()
  const store = matchPath('/store/:storeId/*', pathname)?.params.storeId
  if (store) return { to: `/store/${store}`, label: 'Back to the shop' }
  const register = matchPath('/pos/:storeId/*', pathname)?.params.storeId
  if (register && register !== 'login') return { to: `/pos/${register}`, label: 'Back to the register' }
  if (isAuthenticated) {
    const to = homePath(user, stores, activeStore)
    return { to, label: homeLabel(to) }
  }
  return { to: '/', label: 'Go to the home page' }
}

function ErrorLayout({ code, title, body }: { code: string; title: ReactNode; body: string }) {
  const home = useHome()
  const { pathname } = useLocation()
  // Inside a shop, the dashboard or the register the page already has a header. A crash may have come from the
  // header itself, so that page stands on its own.
  const alone = code !== '404'
  const framed = !alone && !/^\/(store|admin|pos)\//.test(pathname)
  const page = (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-16">
      <div className="flex max-w-lg flex-col items-center gap-5 text-center">
        {alone && <Wordmark className="text-xl text-text" />}
        <p aria-hidden="true" className="text-sm font-medium text-text-secondary">{code}</p>
        <h1 className="title">{title}</h1>
        <p className="text-text-secondary">{body}</p>
        <Link to={home.to} className={buttonStyles({ variant: 'accent', size: 'lg', className: 'mt-2' })}>
          {home.label}
        </Link>
      </div>
    </div>
  )
  return framed ? <SiteFrame>{page}</SiteFrame> : alone ? <main>{page}</main> : page
}

/** Any address the app does not know. Valid routes and their redirects are matched before it. */
export function NotFoundPage() {
  return <ErrorLayout code="404" title="Page not found" body="This page does not exist, or it has moved. Check the address, or go back home." />
}

function CrashPage() {
  return <ErrorLayout code="Error" title="Something went wrong" body="This page hit a problem and could not load. Nothing you entered was lost on our side; please try again." />
}

/**
 * Catches a page that throws while rendering, so one broken page shows the error page instead of a blank
 * screen. `resetKey` (the current address) clears it when the visitor goes somewhere else.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean; key: string }> {
  state = { failed: false, key: this.props.resetKey }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  // A new address clears the failure before rendering, so the next page gets its chance.
  static getDerivedStateFromProps(props: { resetKey: string }, state: { key: string }) {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page error', error, info.componentStack)
    reportError(error)
  }

  render() {
    return this.state.failed ? <CrashPage /> : this.props.children
  }
}

/** The boundary, keyed to the current address so moving to another page recovers from a broken one. */
export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>
}
