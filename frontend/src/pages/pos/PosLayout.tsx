import { useEffect, useState, Suspense, type CSSProperties } from 'react'
import { Wordmark } from '../../components/ui/Wordmark'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import { Link, NavLink, Navigate, Outlet, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { PosProvider, usePos } from '../../context/PosContext'
import { Button } from '../../components/ui/Button'
import { Alert } from '../../components/ui/Alert'
import { Spinner } from '../../components/ui/Spinner'
import { ApiError } from '../../lib/apiClient'
import { posApi } from '../../lib/posApi'
import { readDevice, registerStore } from '../../lib/registerStore'
import type { OfflineCatalog, PosSession, PosShift } from '../../types/pos'
import { DeviceDialog } from './DeviceDialog'
import { CloseShiftDialog } from './ShiftPanels'
import { AccountMenu } from '../../components/nav/AccountMenu'
import { BackLink } from '../../components/nav/BackLink'
import { SessionPending } from '../../components/ui/RequestStates'
import { usePageMeta } from '../../lib/pageMeta'
import { backLabel, dashboardPathFor, isCashierOnly, ownStore } from '../../lib/navigation'

/** /pos: signed out goes to the till login; otherwise straight to the store's register. */
export function PosEntry() {
  const { isLoading, isAuthenticated, sessionError, stores } = useAuth()
  if (isLoading || sessionError) return <SessionPending label="Loading the register" />
  if (!isAuthenticated) return <Navigate to="/pos/login" replace />
  if (stores.length === 0) return <Centered>This account has no shop. Ask the owner to add you as staff.</Centered>
  if (stores.length === 1) return <Navigate to={`/pos/${stores[0].id}`} replace />
  return (
    <Centered>
      <h1 className="title mb-3">Which shop?</h1>
      <ul className="flex flex-col gap-2">
        {stores.map((s) => (
          <li key={s.id}>
            <Link to={`/pos/${s.id}`} className="block rounded-control border border-border px-4 py-3 font-semibold hover:bg-bg">
              {s.name}
            </Link>
          </li>
        ))}
      </ul>
    </Centered>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-bg">
      <div className="w-full max-w-md bg-surface border border-border rounded-2xl p-8 text-sm">{children}</div>
    </div>
  )
}

/** Signs the till in to one store: loads who is at the register and the open shift, then shows the pages. */
export function PosLayout() {
  usePageMeta({ title: 'Register | ZYRO', description: 'The ZYRO point of sale.', robots: 'noindex' })
  const { storeId = '' } = useParams()
  const { isLoading, isAuthenticated, sessionError, retrySession, logout } = useAuth()
  const [data, setData] = useState<{ session: PosSession; shift: PosShift | null; catalog?: OfflineCatalog | null; offline?: boolean } | null>(null)
  const [error, setError] = useState<{ status: number; message: string } | null>(null)

  // The page itself is kept too, so that a reload without the internet still opens the register.
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    navigator.serviceWorker
      .register('/register-sw.js', { scope: '/pos' })
      .then((r) => r.active?.postMessage('keep'))
      .catch(() => undefined)
  }, [])

  // No answer from ZYRO, not even about who is logged in: open with what this device kept, if a shift was open on it.
  useEffect(() => {
    if (!sessionError) return
    let cancelled = false
    void registerStore.readKept(storeId).then((kept) => {
      if (!cancelled && kept?.shift) setData((now) => now ?? { ...kept, offline: true })
    })
    return () => {
      cancelled = true
    }
  }, [storeId, sessionError])

  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    // Back from an offline start, the register on screen stays while this is read.
    setData((now) => (now?.session.store.id === storeId ? now : null))
    setError(null)
    posApi
      .session(storeId)
      .then(async (session) => {
        const at = readDevice(storeId).locationId
        const shift = await posApi.currentShift(storeId, session.locations.some((l) => l.id === at) ? at! : undefined)
        if (!cancelled) setData({ session, shift })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(
          err instanceof ApiError
            ? { status: err.status, message: err.status === 403 ? 'This account is not set up to use the register at this shop.' : (err.detail ?? err.message) }
            : { status: 0, message: 'Could not reach the server. Check the connection and reload.' }
        )
      })
    return () => {
      cancelled = true
    }
  }, [storeId, isAuthenticated])

  if (!data && (isLoading || sessionError)) return <SessionPending label="Loading the register" />
  if (!isAuthenticated && !isLoading && !sessionError) return <Navigate to="/pos/login" replace />
  if (error && !data) {
    return (
      <Centered>
        <Alert>{error.message}</Alert>
        <div className="flex gap-3 mt-4">
          <Button variant="secondary" onClick={() => void logout()}>
            Log out
          </Button>
          <Link to="/pos" className="inline-flex items-center text-sm font-semibold text-brand-ink">
            Choose another shop
          </Link>
        </div>
      </Centered>
    )
  }
  if (!data) {
    return (
      <Centered>
        <Spinner label="Opening the register" />
      </Centered>
    )
  }

  return (
    <PosProvider key={storeId} storeId={storeId} session={data.session} initialShift={data.shift} initialCatalog={data.catalog} startOffline={data.offline} onReconnect={sessionError ? retrySession : undefined}>
      <PosFrame />
    </PosProvider>
  )
}

const sales = (n: number) => (n === 1 ? '1 sale' : `${n} sales`)

/** Shown only when something is waiting: what the cashier can do now, and what happens to the sales made meanwhile. */
function ConnectionBar() {
  const { online, waiting, loginNeeded, sync } = usePos()
  const refused = waiting.filter((w) => w.error)
  if (online && waiting.length === 0) return null

  return (
    <div role="status" className="flex min-h-11 flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-warning/40 bg-warning-soft px-4 py-2 text-center text-sm font-semibold text-text print:hidden">
      {loginNeeded ? (
        <>
          <span>{waiting.length > 0 ? `Log in again to send ${sales(waiting.length)} to ZYRO.` : 'Log in again to go on.'}</span>
          <a href="/pos/login" className="underline underline-offset-4">Log in</a>
        </>
      ) : !online ? (
        <span>No internet. Keep selling for cash{waiting.length > 0 ? `: ${sales(waiting.length)} will be sent when it is back.` : '.'}</span>
      ) : refused.length > 0 ? (
        <>
          <span>{`${sales(refused.length)} could not be sent: ${refused[0].error}`}</span>
          <button type="button" onClick={() => void sync()} className="underline underline-offset-4">Try again</button>
        </>
      ) : (
        <span>{`Sending ${sales(waiting.length)}.`}</span>
      )}
    </div>
  )
}

function PosFrame() {
  const { session, shift, storeId, locationId, online, waiting } = usePos()
  const { stores, chooseStore } = useAuth()
  // The register opens in the same tab, so anyone who also runs the dashboard gets a way back to it.
  // A Cashier's home is the register, so they get none. Built from the user's own stores only.
  const mine = ownStore(stores, storeId)
  const dashboard = mine && !isCashierOnly(mine) ? dashboardPathFor(mine) : null
  const [closing, setClosing] = useState(false)
  const [settings, setSettings] = useState(false)

  const link = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-semibold transition-colors ${isActive ? 'bg-brand text-on-brand' : 'text-on-inverse/75 hover:text-on-inverse'}`

  return (
    // What is above the register, so that it fills the rest of the screen exactly.
    <div className="min-h-screen flex flex-col bg-bg print:bg-surface" style={{ '--pos-top': online && waiting.length === 0 ? '65px' : '110px' } as CSSProperties}>
      <header className="bg-inverse text-on-inverse flex flex-wrap items-center min-h-16 gap-x-6 gap-y-2 border-b border-border px-4 py-2 print:hidden sm:px-6">
        {/* The logo goes to this person's home: the dashboard for an owner or Manager, the register for a Cashier. */}
        <Link
          to={dashboard ?? `/pos/${storeId}`}
          onClick={() => dashboard && chooseStore(storeId)}
          aria-label="ZYRO, go to your home page"
          className="inline-flex min-h-11 items-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Wordmark className="text-2xl" />
        </Link>
        <div className="max-w-48 truncate text-sm text-on-inverse/75 max-xl:hidden">{session.store.name}{session.locations.length > 1 && `, ${session.locations.find((l) => l.id === locationId)?.name}`}</div>
        <nav aria-label="Register sections" className="flex gap-1 max-md:order-last max-md:w-full">
          <NavLink to={`/pos/${storeId}`} end className={link}>
            Register
          </NavLink>
          <NavLink to={`/pos/${storeId}/history`} className={link}>
            Sales
          </NavLink>
          {session.permissions.analytics && (
            <NavLink to={`/pos/${storeId}/summary`} className={link}>
              Daily summary
            </NavLink>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-2 text-sm">
          {dashboard && (
            <BackLink to={dashboard} label={backLabel(dashboard)} className="max-lg:hidden" onClick={() => chooseStore(storeId)} />
          )}
          {/* The drawer is counted against what was sold, so every sale has to have arrived first. */}
          {shift && (
            <Button variant="secondary" size="sm" className="whitespace-nowrap" disabled={!online || waiting.length > 0} onClick={() => setClosing(true)}>
              Close shift
            </Button>
          )}
          <AccountMenu>
            <div className="flex min-h-10 items-center justify-between px-3 text-sm font-medium">
              Appearance
              <ThemeToggle />
            </div>
            <button type="button" onClick={() => setSettings(true)} className="block w-full rounded-control px-3 py-2.5 text-left text-sm font-medium text-text hover:bg-subtle focus-visible:outline-2 focus-visible:outline-ring">
              This register
            </button>
          </AccountMenu>
        </div>
      </header>

      <ConnectionBar />

      <main className="flex-1 min-h-0">
        {/* Only the page area waits while a page's code loads, so the header, menu and sidebar stay put. */}
        <Suspense fallback={<div className="flex justify-center py-16"><Spinner label="Loading" /></div>}>
          <Outlet />
        </Suspense>
      </main>

      {closing && <CloseShiftDialog onClose={() => setClosing(false)} />}
      {settings && <DeviceDialog onClose={() => setSettings(false)} />}
    </div>
  )
}
