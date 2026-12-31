import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiError, apiFetch, restoreSession, setAccessToken } from '../lib/apiClient'
import { MESSAGES } from '../lib/requestErrors'
import { writeSessionHint } from '../lib/sessionHint'
import { registerStore } from '../lib/registerStore'
import { forgetConversation } from '../lib/assistantId'
import { ACTIVE_STORE_KEY, pickActiveStore } from '../lib/navigation'
import type { AuthSession, User } from '../types/api'
import type { MyStore } from '../types/store'

interface RegisterInput {
  email: string
  password: string
  storeName: string
  storeSlug: string
  /** The currency the store sells in; the server defaults to USD when it is left out. */
  currency?: string
  /** False: the shop stays closed until its owner opens it. */
  open?: boolean
}

interface CustomerRegisterInput {
  email: string
  password: string
  name?: string
  /** The shop they sign up at, so the link in the email brings them back to it. */
  storeId?: string
}

interface LoginInput {
  email: string
  password: string
}

interface AuthContextValue {
  user: User | null
  stores: MyStore[]
  /** The store the admin UI currently operates on: defaults to the first store the user has. */
  activeStore: MyStore | null
  /** Switch the dashboard to another of the user's own stores. An id that is not theirs is ignored. */
  chooseStore: (storeId: string) => void
  isLoading: boolean
  isAuthenticated: boolean
  /** Set when the page-load restore could not reach the server (asleep, busy, offline): the visitor
   *  may well be signed in, so protected pages offer retrySession instead of the login form. */
  sessionError: string | null
  retrySession: () => void
  /** Returns the signed-in user's shops, so the caller can route straight away (Issue 2): context
   *  state has not re-rendered yet at the moment login() resolves. */
  login: (input: LoginInput) => Promise<{ user: User; stores: MyStore[] } | TwoFactorNeeded>
  /** A platform admin's second step (2026-12): the challenge from login() and an app or recovery code. */
  completeTwoFactor: (challenge: string, factor: { code: string } | { recoveryCode: string }) => Promise<{ user: User; stores: MyStore[] }>
  register: (input: RegisterInput) => Promise<void>
  /** A shopper's account: no store, works at every store. */
  registerCustomer: (input: CustomerRegisterInput) => Promise<void>
  /** Reads the profile again after it changed (its name, a confirmed email). */
  refreshUser: () => Promise<void>
  /** Reads the shops again after one of them changed. */
  refreshStores: () => Promise<void>
  logout: () => Promise<void>
}

/** Two-step login is on: the password was right, now a code is needed (valid 5 minutes). */
export interface TwoFactorNeeded {
  twoFactorRequired: true
  /** Their way back in without a phone is another page. */
  platformAdmin: boolean
  challenge: string
}

const AuthContext = createContext<AuthContextValue | null>(null)

/** No answer from the server at all, or the proxy's "asleep or busy" answer: not a statement about the session. */
function unreachable(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 0 || err.status >= 500 || err.status === 429)
}

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.message : MESSAGES.unreachable
}

async function loadSessionData(): Promise<{ user: User; stores: MyStore[] }> {
  const [user, stores] = await Promise.all([
    apiFetch<User>('/users/me'),
    apiFetch<MyStore[]>('/users/me/stores'),
  ])
  return { user, stores }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [stores, setStores] = useState<MyStore[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [sessionError, setSessionError] = useState<string | null>(null)

  // On first load, a returning user has no in-memory access token but may still have a
  // valid httpOnly refresh cookie; try to restore the session silently before rendering
  // protected routes, so a page reload doesn't force a re-login.
  //
  // hasAttemptedRestore guards against React 18/19 StrictMode double-invoking this effect
  // in development: refresh rotates the token (deletes the old one, issues a new one), so
  // firing it twice concurrently is a real race, not just a wasted duplicate request; the
  // backend now handles that race safely (auth.service.ts), but there's no reason to fire
  // it twice on every single mount regardless.
  //
  // A restore that cannot reach the server (asleep, busy, offline) ends in sessionError rather than
  // "signed out", and never leaves the page waiting forever (Prompt 9).
  const runRestore = useCallback(async () => {
    setIsLoading(true)
    setSessionError(null)
    try {
      const refreshed = await restoreSession()
      if (refreshed) {
        try {
          const session = await loadSessionData()
          setUser(session.user)
          setStores(session.stores)
        } catch (err) {
          setAccessToken(null)
          if (unreachable(err)) setSessionError(errorText(err))
        }
      }
    } catch (err) {
      setSessionError(errorText(err))
    } finally {
      setIsLoading(false)
    }
  }, [])

  const hasAttemptedRestore = useRef(false)
  useEffect(() => {
    if (hasAttemptedRestore.current) return
    hasAttemptedRestore.current = true
    void runRestore()
  }, [runRestore])

  const retrySession = useCallback(() => void runRestore(), [runRestore])

  // Which of the user's stores the dashboard shows (Prompt 9). Remembered on this browser only, and only
  // ever one of the stores the server listed for this user: pickActiveStore falls back to the first.
  const [pickedStoreId, setPickedStoreId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_STORE_KEY)
    } catch {
      return null
    }
  })
  function choosePicked(storeId: string | null) {
    setPickedStoreId(storeId)
    try {
      if (storeId) localStorage.setItem(ACTIVE_STORE_KEY, storeId)
      else localStorage.removeItem(ACTIVE_STORE_KEY)
    } catch {
      // Storage switched off: the choice still holds for this visit.
    }
  }

  async function login(input: LoginInput) {
    const answer = await apiFetch<AuthSession | TwoFactorNeeded>('/auth/login', { method: 'POST', body: input })
    if ('twoFactorRequired' in answer) return answer
    return startSession(answer.accessToken)
  }

  async function completeTwoFactor(challenge: string, factor: { code: string } | { recoveryCode: string }) {
    const session = await apiFetch<AuthSession>('/auth/login/two-factor', { method: 'POST', body: { challenge, ...factor } })
    return startSession(session.accessToken)
  }

  async function startSession(token: string) {
    setAccessToken(token)
    writeSessionHint(true)
    forgetConversation() // a different person may be signing in on this browser
    // The sign-in answer has no platformAdmin flag; /users/me does.
    const session = await loadSessionData()
    setUser(session.user)
    setStores(session.stores)
    return session
  }

  async function register(input: RegisterInput) {
    const session = await apiFetch<AuthSession>('/auth/register', { method: 'POST', body: input })
    await startSession(session.accessToken)
  }

  async function registerCustomer(input: CustomerRegisterInput) {
    const session = await apiFetch<AuthSession>('/auth/register-customer', { method: 'POST', body: input })
    await startSession(session.accessToken)
  }

  async function refreshUser() {
    setUser(await apiFetch<User>('/users/me'))
  }

  async function refreshStores() {
    setStores(await apiFetch<MyStore[]>('/users/me/stores'))
  }

  async function logout() {
    choosePicked(null)
    void registerStore.forget()
    forgetConversation() // the next person on this browser starts their own chat, even if the request below fails
    await apiFetch('/auth/logout', { method: 'POST' })
    setAccessToken(null)
    writeSessionHint(false)
    setUser(null)
    setStores([])
  }

  const value: AuthContextValue = {
    user,
    stores,
    activeStore: pickActiveStore(stores, pickedStoreId),
    chooseStore: (storeId: string) => {
      if (stores.some((s) => s.id === storeId)) choosePicked(storeId)
    },
    isLoading,
    isAuthenticated: user !== null,
    sessionError,
    retrySession,
    login,
    completeTwoFactor,
    register,
    registerCustomer,
    refreshUser,
    refreshStores,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
