// What the web app does when the API is slow or cannot be reached (src/lib/requestErrors.ts,
// Prompt 9): which failures are the proxy's "asleep or busy" answer, what is retried, when the
// "waking up" message shows, and when a page-load restore may sign somebody out.
//
// Run: npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  MESSAGES,
  createSlowTracker,
  failureMessage,
  isGatewayFailure,
  restoreOutcome,
  shouldRetry,
} from '../src/lib/requestErrors.ts'

describe('a proxy error page versus an answer from the API', () => {
  it('treats a 502, 503 or 504 that is not JSON as the server waking up or busy', () => {
    for (const status of [502, 503, 504]) {
      assert.equal(isGatewayFailure(status, 'text/html; charset=utf-8'), true)
      assert.equal(isGatewayFailure(status, null), true)
    }
  })

  it('keeps the API\'s own JSON problem answers, which already say what went wrong', () => {
    assert.equal(isGatewayFailure(503, 'application/problem+json'), false)
    assert.equal(isGatewayFailure(503, 'application/json; charset=utf-8'), false)
  })

  it('is never about ordinary errors', () => {
    for (const status of [200, 400, 401, 404, 429, 500]) assert.equal(isGatewayFailure(status, 'text/html'), false)
  })
})

describe('the one automatic retry', () => {
  it('retries a read once when it never reached the API', () => {
    assert.equal(shouldRetry('GET', 'network', 0), true)
    assert.equal(shouldRetry('get', 'gateway', 0), true)
  })

  it('never retries twice, never retries a timeout, and never retries a success', () => {
    assert.equal(shouldRetry('GET', 'network', 1), false)
    assert.equal(shouldRetry('GET', 'timeout', 0), false)
    assert.equal(shouldRetry('GET', null, 0), false)
  })

  it('never repeats a write, so an order or payment is never sent twice', () => {
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
      assert.equal(shouldRetry(method, 'network', 0), false)
      assert.equal(shouldRetry(method, 'gateway', 0), false)
    }
  })
})

describe('the words shown', () => {
  it('are plain, never "Failed to fetch" or a status name', () => {
    for (const kind of ['network', 'timeout', 'gateway'] as const) {
      const text = failureMessage(kind)
      assert.doesNotMatch(text, /fetch|gateway|unavailable|\b50\d\b/i)
      assert.match(text, /try again/i)
    }
    assert.equal(MESSAGES.waking, 'Waking up the server, this can take up to a minute the first time.')
  })
})

describe('restoring the session on page load', () => {
  it('signs out only when the API says there is no session', () => {
    for (const status of [400, 401, 403]) assert.equal(restoreOutcome(status), 'signed-out')
    assert.equal(restoreOutcome(200), 'signed-in')
  })

  it('keeps the visitor signed in when the server is asleep, busy or rate-limiting', () => {
    for (const status of [429, 500, 502, 503, 504]) assert.equal(restoreOutcome(status), 'unreachable')
  })
})

describe('the "waking up" message', () => {
  function fakeTimers() {
    const pending = new Map<number, () => void>()
    let next = 1
    return {
      timers: {
        setTimeout: (fn: () => void) => {
          const id = next++
          pending.set(id, fn)
          return id
        },
        clearTimeout: (id: unknown) => void pending.delete(id as number),
      },
      fireAll: () => {
        const fns = [...pending.values()]
        pending.clear()
        for (const fn of fns) fn()
      },
    }
  }

  it('does not show for a request that answers quickly', () => {
    const seen: boolean[] = []
    const { timers } = fakeTimers()
    const tracker = createSlowTracker((s) => seen.push(s), 4000, timers)
    const done = tracker.start()
    done()
    assert.deepEqual(seen, [])
  })

  it('shows once a request is slow, and hides when the last slow one ends', () => {
    const seen: boolean[] = []
    const { timers, fireAll } = fakeTimers()
    const tracker = createSlowTracker((s) => seen.push(s), 4000, timers)
    const first = tracker.start()
    const second = tracker.start()
    fireAll()
    assert.deepEqual(seen, [true])
    first()
    assert.deepEqual(seen, [true], 'still one slow request waiting')
    second()
    second() // ending twice changes nothing
    assert.deepEqual(seen, [true, false])
  })
})
