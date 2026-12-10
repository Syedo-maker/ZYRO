/**
 * What the web app does when the API is slow or cannot be reached (Prompt 9).
 *
 * The demo API runs on a free server that sleeps when nobody uses it. The first request after a
 * quiet spell wakes it, which can take about a minute, and the proxy in front of it may answer with
 * an error page instead of waiting. Without these rules a visitor saw a blank page, a spinner that
 * never explained itself, raw words such as "Failed to fetch", or even "Store not found", and a
 * signed-in owner could be signed out on the screen while their session was still valid.
 *
 * Pure functions only, so they can be tested without a browser (tests/requestErrors.test.ts).
 */

/** After this long a request counts as slow, and the "waking up" message appears. */
export const WAKE_NOTICE_MS = 4000
/** A read (GET) is given up after this long, then shown as an error with a Retry button. */
export const READ_TIMEOUT_MS = 90_000
/** The pause before the one automatic retry of a read that failed on the way to the server. */
export const RETRY_DELAY_MS = 2000

export const MESSAGES = {
  waking: 'Waking up the server, this can take up to a minute the first time.',
  unreachable: 'Could not reach ZYRO. Check your internet connection, then try again.',
  timeout: 'ZYRO is taking too long to answer. Please try again.',
  busy: 'ZYRO is starting up or busy right now. Please try again in a moment.',
} as const

/** Why a request never got a real answer from the API. */
export type FailureKind = 'network' | 'timeout' | 'gateway'

/**
 * A 502, 503 or 504 from the proxy in front of the API (a sleeping or restarting server), rather
 * than an answer from the API itself. The API's own errors are always JSON problem documents with
 * a meaningful title, and those are shown as they are.
 */
export function isGatewayFailure(status: number, contentType: string | null): boolean {
  return (status === 502 || status === 503 || status === 504) && !(contentType ?? '').toLowerCase().includes('json')
}

/**
 * Only a read is retried, and only once: reading twice changes nothing, while sending an order or a
 * payment twice could. A timeout is not retried either: the visitor has already waited long enough.
 */
export function shouldRetry(method: string, kind: FailureKind | null, attempt: number): boolean {
  return kind !== null && kind !== 'timeout' && attempt === 0 && method.toUpperCase() === 'GET'
}

/** The words shown for a request that never got a real answer. */
export function failureMessage(kind: FailureKind): string {
  return kind === 'network' ? MESSAGES.unreachable : kind === 'timeout' ? MESSAGES.timeout : MESSAGES.busy
}

export type RestoreOutcome = 'signed-in' | 'signed-out' | 'unreachable'

/**
 * What a page-load session restore answered. Only the API saying "no session" signs the visitor
 * out; a server that is asleep, overloaded or rate-limiting says nothing about the session, so the
 * visitor stays signed in and is offered a retry.
 */
export function restoreOutcome(status: number): RestoreOutcome {
  if (status >= 200 && status < 300) return 'signed-in'
  if (status === 400 || status === 401 || status === 403) return 'signed-out'
  return 'unreachable'
}

interface Timers {
  setTimeout: (fn: () => void, ms: number) => unknown
  clearTimeout: (id: unknown) => void
}

/**
 * Counts requests that have been waiting longer than `noticeMs`, and says when that count goes from
 * none to some (show the waking message) and back to none (hide it).
 */
export function createSlowTracker(
  onChange: (slow: boolean) => void,
  noticeMs: number = WAKE_NOTICE_MS,
  timers: Timers = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) },
) {
  let slow = 0
  return {
    /** Call when a request starts; call the returned function once when it ends, however it ends. */
    start(): () => void {
      let fired = false
      let ended = false
      const id = timers.setTimeout(() => {
        fired = true
        slow += 1
        if (slow === 1) onChange(true)
      }, noticeMs)
      return () => {
        if (ended) return
        ended = true
        timers.clearTimeout(id)
        if (!fired) return
        slow -= 1
        if (slow === 0) onChange(false)
      }
    },
  }
}
