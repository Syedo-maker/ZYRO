// Talks to the backend per backend/openapi.yaml. Defaults to a relative path so requests
// go through Vite's dev-server proxy (vite.config.ts) and stay same-origin: needed for
// the httpOnly refresh-token cookie to be sent reliably. Override via VITE_API_URL for a
// deployment where the frontend and backend aren't proxied together.
import { readSessionHint, shouldTryRestore, writeSessionHint } from './sessionHint'
import {
  READ_TIMEOUT_MS,
  RETRY_DELAY_MS,
  createSlowTracker,
  failureMessage,
  isGatewayFailure,
  restoreOutcome,
  shouldRetry,
  type FailureKind,
} from './requestErrors'

export let API_BASE_URL: string = import.meta.env.VITE_API_URL ?? '/api/v1'
/** On a shop's own domain the API is reached through that same domain, or the login cookie would not be sent. */
export function callThisSite() {
  API_BASE_URL = '/api/v1'
}

// Whether any request has been waiting long enough to explain the wait (lib/requestErrors.ts).
// The WakingNotice component listens, so every screen gets the same message.
let slowNow = false
const slowListeners = new Set<(slow: boolean) => void>()
const slowTracker = createSlowTracker((slow) => {
  slowNow = slow
  for (const listen of slowListeners) listen(slow)
})

/** Hear when requests start or stop being slow. Returns the way to stop listening. */
export function subscribeSlow(listen: (slow: boolean) => void): () => void {
  slowListeners.add(listen)
  listen(slowNow)
  return () => {
    slowListeners.delete(listen)
  }
}

// Access token lives in memory only (not localStorage) so it isn't reachable by an
// XSS payload reading browser storage; matches the backend's own httpOnly-cookie
// choice for the refresh token (see documentation/Phase1_Module1_Auth_MultiTenancy.md).
let accessToken: string | null = null

export function setAccessToken(token: string | null) {
  accessToken = token
}

export class ApiError extends Error {
  status: number
  type: string
  detail?: string
  /** Any other members of the problem body, e.g. `upgrade` on a 402 plan limit. */
  extra: Record<string, unknown>

  constructor(status: number, type: string, title: string, detail?: string, extra: Record<string, unknown> = {}) {
    super(title)
    this.status = status
    this.type = type
    this.detail = detail
    this.extra = extra
  }
}

/** Whether the request got no answer from ZYRO at all: no internet, a time limit, or a sleeping server. */
export function isUnreachable(err: unknown): boolean {
  if (err instanceof ApiError) return /\/errors\/(network|timeout|gateway)$/.test(err.type)
  return err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')
}

async function parseErrorBody(res: Response): Promise<ApiError> {
  try {
    const body = await res.json()
    const { type, title, status: _status, detail, ...extra } = body
    return new ApiError(res.status, type ?? 'about:blank', title ?? res.statusText, detail, extra)
  } catch {
    return new ApiError(res.status, 'about:blank', res.statusText)
  }
}

interface ApiFetchOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  /** Internal: prevents infinite refresh loops. */
  _isRetry?: boolean
}

/**
 * One request, with the rules for a slow or sleeping server: a time limit on reads, one automatic
 * retry of a read that never reached the API, and plain words instead of "Failed to fetch" when it
 * still fails. Throws an ApiError (status 0 when there was no answer at all); returns the API's own
 * answer, error or not, otherwise.
 */
async function send(url: string, init: RequestInit): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase()
  const done = slowTracker.start()
  try {
    for (let attempt = 0; ; attempt++) {
      // Writes get no time limit: giving up on an order the server may still be saving would invite a second one.
      const limit = method === 'GET' && !init.signal ? new AbortController() : null
      const timer = limit ? setTimeout(() => limit.abort(), READ_TIMEOUT_MS) : null
      let kind: FailureKind | null = null
      let res: Response | null = null
      try {
        res = await fetch(url, limit ? { ...init, signal: limit.signal } : init)
        if (isGatewayFailure(res.status, res.headers.get('content-type'))) kind = 'gateway'
      } catch (err) {
        if (init.signal?.aborted) throw err // the caller cancelled it on purpose
        kind = limit?.signal.aborted ? 'timeout' : 'network'
      } finally {
        if (timer) clearTimeout(timer)
      }
      if (kind === null && res) return res
      if (shouldRetry(method, kind, attempt)) {
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS))
        continue
      }
      throw new ApiError(res?.status ?? 0, `https://zyro.dev/errors/${kind}`, failureMessage(kind!))
    }
  } finally {
    done()
  }
}

async function refreshAccessToken(): Promise<boolean> {
  const res = await send(`${API_BASE_URL}/auth/refresh`, { method: 'POST', credentials: 'include' })
  if (!res.ok) {
    // Only the API saying "no session" signs this browser out. A sleeping or busy server says
    // nothing about the session, so the visitor stays signed in and the caller offers a retry.
    if (restoreOutcome(res.status) !== 'signed-out') throw await parseErrorBody(res)
    writeSessionHint(false)
    return false
  }
  const data = (await res.json()) as { accessToken: string }
  setAccessToken(data.accessToken)
  writeSessionHint(true)
  return true
}

/** The page-load restore: skipped for a visitor known to be signed out, so their console stays clean. */
async function restoreSession(): Promise<boolean> {
  if (!shouldTryRestore(readSessionHint())) return false
  return refreshAccessToken()
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { body, _isRetry, headers, ...rest } = options
  const isFormData = body instanceof FormData
  // Text goes as it is (a CSV file); the caller names its type.
  const isText = typeof body === 'string'

  const res = await send(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: 'include', // always sent: the httpOnly refresh cookie rides along even on requests that don't need it
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : isFormData || isText ? (body as FormData | string) : JSON.stringify(body),
  })

  if (res.status === 401 && !_isRetry) {
    const refreshed = await refreshAccessToken()
    if (refreshed) return apiFetch<T>(path, { ...options, _isRetry: true })
  }

  if (!res.ok) throw await parseErrorBody(res)
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

/** A file from the API (the feedback CSV export), signed in the same way as apiFetch, with one retry after a refresh. */
export async function apiDownload(path: string, _isRetry = false): Promise<Blob> {
  const res = await send(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  })
  if (res.status === 401 && !_isRetry && (await refreshAccessToken())) return apiDownload(path, true)
  if (!res.ok) throw await parseErrorBody(res)
  return res.blob()
}

/** What to show on the login and register forms. Rate-limit answers say how long to wait. */
export function authErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    return err.status === 429 && err.detail ? `${err.message}. ${err.detail}` : err.message
  }
  return 'Something went wrong. Please try again.'
}

export { refreshAccessToken, restoreSession }
