import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Download, Star } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { FIELD } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { formatDateTime } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { feedbackApi, type FeedbackItem, type FeedbackPage } from '../../lib/feedbackApi'
import { FEEDBACK_STATUSES, FEEDBACK_TYPES, STATUS_LABELS, TYPE_LABELS, filterQuery, ratingLabel, type FeedbackStatus } from '../../lib/feedback'

const PAGE_SIZE = 25
const FILTERS = ['type', 'rating', 'status', 'from', 'to', 'q'] as const
const STATUS_TONE: Record<FeedbackStatus, 'warning' | 'neutral' | 'success'> = { new: 'warning', seen: 'neutral', done: 'success' }
const SELECT = `h-11 ${FIELD} border-border-input`

/** "4 out of 5" read aloud, four filled stars shown. */
function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center" role="img" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden="true" className={`h-4 w-4 ${n <= rating ? 'fill-accent text-accent-ink' : 'text-text-muted'}`} strokeWidth={1.75} />
      ))}
    </span>
  )
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold">{value}</p>
    </div>
  )
}

/**
 * The feedback inbox (Send feedback, 2026-12). Platform admins only: the server checks that on every
 * request; this page only avoids showing an empty screen to anyone else. Every message is shown as
 * plain text, never as HTML or a link.
 */
export function FeedbackInboxPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [page, setPage] = useState<FeedbackPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [search, setSearch] = useState(params.get('q') ?? '')

  const offset = Math.max(0, Number(params.get('offset') ?? 0) || 0)
  const filters = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) ?? undefined])) as Record<(typeof FILTERS)[number], string | undefined>
  const query = filterQuery({ ...filters, limit: PAGE_SIZE, offset })
  const exportQuery = filterQuery(filters)

  useEffect(() => {
    if (!user?.platformAdmin) return
    let cancelled = false
    feedbackApi
      .list(query)
      .then((p) => {
        if (cancelled) return
        setPage(p)
        setError(null)
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
    return () => {
      cancelled = true
    }
  }, [query, user?.platformAdmin])

  // Built from the address bar as it is now, not from this render's copy (React Router's updater also
  // hands over the last render's), so a filter changed straight after a search keeps the search.
  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(window.location.search)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'offset') next.delete('offset')
    setParams(next)
  }

  function submitSearch(e: FormEvent) {
    e.preventDefault()
    setFilter('q', search.trim())
  }

  async function exportCsv() {
    setExporting(true)
    try {
      const blob = await feedbackApi.exportCsv(exportQuery)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `zyro-feedback-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.append(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  if (!user?.platformAdmin) return <Alert tone="info">Platform administrators only.</Alert>
  const s = page?.summary
  const anyFilter = FILTERS.some((k) => params.get(k))

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Feedback</h1>
          <p className="mt-1 text-sm text-text-secondary">What testers sent with "Send feedback". Only platform admins can see this.</p>
        </div>
        <Button variant="secondary" onClick={() => void exportCsv()} loading={exporting}>
          <Download aria-hidden="true" className="h-4 w-4" />
          Export CSV
        </Button>
      </div>

      {s && (
        <section aria-label="Feedback totals" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Tile label="Total" value={String(s.total)} />
          <Tile label="New" value={String(s.byStatus.new)} />
          <Tile label="Seen" value={String(s.byStatus.seen)} />
          <Tile label="Done" value={String(s.byStatus.done)} />
          <Tile label="Average rating" value={ratingLabel(s.averageRating)} />
        </section>
      )}
      {s && (
        <p className="-mt-3 text-xs text-text-muted">
          {FEEDBACK_TYPES.map((t) => `${TYPE_LABELS[t]}: ${s.byType[t]}`).join(' · ')}
        </p>
      )}

      <section aria-label="Filters" className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <form onSubmit={submitSearch} role="search" className="flex gap-2">
          <label htmlFor="feedback-search" className="sr-only">
            Search feedback
          </label>
          <input id="feedback-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search messages, emails, pages and notes" maxLength={100} className={`${SELECT} min-w-0 flex-1`} />
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-secondary">
            Type
            <select value={filters.type ?? ''} onChange={(e) => setFilter('type', e.target.value)} className={SELECT}>
              <option value="">All types</option>
              {FEEDBACK_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-secondary">
            Rating
            <select value={filters.rating ?? ''} onChange={(e) => setFilter('rating', e.target.value)} className={SELECT}>
              <option value="">Any rating</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'star' : 'stars'}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-secondary">
            Status
            <select value={filters.status ?? ''} onChange={(e) => setFilter('status', e.target.value)} className={SELECT}>
              <option value="">Any status</option>
              {FEEDBACK_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-secondary">
            From
            <input type="date" value={filters.from ?? ''} onChange={(e) => setFilter('from', e.target.value)} className={SELECT} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-secondary">
            To
            <input type="date" value={filters.to ?? ''} onChange={(e) => setFilter('to', e.target.value)} className={SELECT} />
          </label>
        </div>
        {anyFilter && (
          <button
            type="button"
            onClick={() => {
              setSearch('')
              setParams(new URLSearchParams())
            }}
            className="self-start text-sm font-semibold underline underline-offset-4"
          >
            Clear filters
          </button>
        )}
      </section>

      {error && <Alert>{error}</Alert>}
      {!page ? (
        !error && <Spinner label="Loading feedback" />
      ) : page.items.length === 0 ? (
        <p className="text-sm text-text-secondary">{anyFilter ? 'No feedback matches these filters.' : 'No feedback yet.'}</p>
      ) : (
        <>
          <p className="text-sm text-text-secondary" aria-live="polite">
            Showing {page.offset + 1} to {page.offset + page.items.length} of {page.total}
          </p>
          <ul aria-label="Feedback messages" className="flex flex-col gap-3">
            {page.items.map((f) => (
              <li key={f.id} className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <Stars rating={f.rating} />
                  <Badge tone="neutral">{TYPE_LABELS[f.type]}</Badge>
                  <Badge tone={STATUS_TONE[f.status]}>{STATUS_LABELS[f.status]}</Badge>
                  <span className="text-text-muted">{formatDateTime(f.createdAt)}</span>
                </div>
                <p className="line-clamp-2 whitespace-pre-wrap break-words text-sm">{f.message}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                  <span className="min-w-0 break-all">
                    {f.pagePath}
                    {f.accountEmail ? ' · signed in' : ''}
                    {f.contactEmail ? ' · wants a reply' : ''}
                  </span>
                  <Link to={`/admin/platform/feedback/${f.id}`} className="text-sm font-semibold text-text underline underline-offset-4">
                    Open<span className="sr-only"> feedback from {formatDateTime(f.createdAt)}</span>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          <nav aria-label="Pages" className="flex items-center justify-between gap-3">
            <Button variant="secondary" disabled={offset === 0} onClick={() => setFilter('offset', String(Math.max(0, offset - PAGE_SIZE)))}>
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={offset + page.items.length >= page.total}
              onClick={() => setFilter('offset', String(offset + PAGE_SIZE))}
            >
              Next
            </Button>
          </nav>
        </>
      )}
    </div>
  )
}

/** One message in full, with its status and the admin note. */
export function FeedbackDetailPage() {
  const { user } = useAuth()
  const { id = '' } = useParams()
  const [item, setItem] = useState<FeedbackItem | null>(null)
  const [status, setStatus] = useState<FeedbackStatus>('new')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!user?.platformAdmin) return
    let cancelled = false
    feedbackApi
      .get(id)
      .then((f) => {
        if (cancelled) return
        setItem(f)
        setStatus(f.status)
        setNote(f.adminNote ?? '')
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
    return () => {
      cancelled = true
    }
  }, [id, user?.platformAdmin])

  async function save(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      const f = await feedbackApi.update(id, { status, adminNote: note.trim() || null })
      setItem(f)
      setSaved(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  if (!user?.platformAdmin) return <Alert tone="info">Platform administrators only.</Alert>
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link to="/admin/platform/feedback" className="text-sm font-semibold underline underline-offset-4">
        Back to all feedback
      </Link>
      {error && <Alert>{error}</Alert>}
      {!item ? (
        !error && <Spinner label="Loading the feedback" />
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-xl font-bold">{TYPE_LABELS[item.type]}</h1>
              <Stars rating={item.rating} />
              <Badge tone={STATUS_TONE[item.status]}>{STATUS_LABELS[item.status]}</Badge>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{item.message}</p>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
              <dt className="text-text-muted">Sent</dt>
              <dd>{formatDateTime(item.createdAt)}</dd>
              <dt className="text-text-muted">Page</dt>
              <dd className="break-all">{item.pagePath}</dd>
              <dt className="text-text-muted">App version</dt>
              <dd className="break-all">{item.appVersion}</dd>
              <dt className="text-text-muted">Reply to</dt>
              <dd className="break-all">{item.contactEmail ?? 'No email given'}</dd>
              <dt className="text-text-muted">Account</dt>
              <dd className="break-all">{item.accountEmail ?? 'Not signed in'}</dd>
            </dl>
          </div>

          <form onSubmit={save} className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-bold">Follow-up</h2>
            <label className="flex max-w-xs flex-col gap-1 text-xs font-semibold text-text-secondary">
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value as FeedbackStatus)} className={SELECT}>
                {FEEDBACK_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-text-secondary">
              Admin note (only platform admins see it)
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={4} className={`${FIELD} border-border-input py-2.5`} />
            </label>
            {saved && <Alert tone="success">Saved.</Alert>}
            <div>
              <Button type="submit" loading={saving}>
                Save
              </Button>
            </div>
          </form>
        </>
      )}
    </div>
  )
}
