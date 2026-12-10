import { useEffect, useState } from 'react'
import { subscribeSlow } from '../../lib/apiClient'
import { MESSAGES } from '../../lib/requestErrors'
import { useAuth } from '../../context/AuthContext'
import { Alert } from './Alert'
import { Button } from './Button'
import { Spinner } from './Spinner'

/**
 * Shown on every screen while a request has been waiting a few seconds: the free server that runs
 * the demo sleeps when nobody uses it, and waking it can take about a minute (Prompt 9). Without
 * this the wait looked like a broken page.
 */
export function WakingNotice() {
  const [slow, setSlow] = useState(false)
  useEffect(() => subscribeSlow(setSlow), [])
  if (!slow) return null
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[var(--z-toast)] flex justify-center px-4 pt-3"
    >
      <p className="flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-text shadow-[var(--shadow-depth-md)]">
        <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-border border-t-brand-ink" />
        {MESSAGES.waking}
      </p>
    </div>
  )
}

/** A failed load, said in plain words, with a way to try again. Never an empty list in disguise. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <Alert>{message}</Alert>
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}

/**
 * The whole page while the visitor's session is still being restored, or could not be because the
 * server did not answer. Used instead of a blank page by every screen that needs to know who is
 * signed in before it can show anything.
 */
export function SessionPending({ label, inline = false }: { label: string; inline?: boolean }) {
  const { sessionError, retrySession } = useAuth()
  const Wrapper = inline ? 'div' : 'main'
  return (
    <Wrapper className={`flex items-center justify-center px-4 text-text ${inline ? 'py-12' : 'min-h-screen bg-bg'}`}>
      {sessionError ? (
        <div className="w-full max-w-md">
          <LoadError message={sessionError} onRetry={retrySession} />
        </div>
      ) : (
        <Spinner label={label} />
      )}
    </Wrapper>
  )
}
