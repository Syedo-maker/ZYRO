import { useEffect, useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { useToast } from '../../components/ui/useToast'
import { ApiError } from '../../lib/apiClient'
import { upgradeHintOf } from '../../lib/billingApi'
import { UpgradeNotice } from '../../components/billing/UpgradeNotice'
import { errorMessage } from '../../lib/ordersApi'
import { aiUsageApi, aiDescriptionApi, aiSuggestionsApi, aiReviewSummaryApi, aiMarketingApi } from '../../lib/aiContentApi'
import type { AiDescriptionDraft, AiUsageQuota, AutoTagSuggestion, MarketingChannel, MarketingTone, ReviewSummaryStatus, SeoMetadataSuggestion } from '../../types/shop'

const CHANNELS: { value: MarketingChannel; label: string }[] = [
  { value: 'social_post', label: 'Social media post' },
  { value: 'email', label: 'Email' },
  { value: 'ad_headlines', label: 'Ad headlines' },
]
const TONES: { value: MarketingTone; label: string }[] = [
  { value: 'friendly', label: 'Friendly' },
  { value: 'professional', label: 'Professional' },
  { value: 'playful', label: 'Playful' },
  { value: 'luxury', label: 'Luxury' },
]
const fieldClass = 'h-9 rounded-control border border-border-input bg-surface px-3 text-sm outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30'

interface AiToolsPanelProps {
  storeId: string
  productId: string
  /** Copies the published/drafted text straight into the description field, for the merchant to review before saving the form. */
  onApplyDescription: (text: string) => void
  onApplyCategoryAndTags: (category: string, tags: string[]) => void
  onApplySeo: (seoTitle: string, seoDescription: string) => void
}

/** One line: "12 of 50 AI generations used this month", or a plain refused message once exhausted. */
function QuotaLine({ usage }: { usage: AiUsageQuota | null }) {
  if (!usage) return null
  const remaining = usage.generationsLimit - usage.generationsUsed
  return (
    <p className="text-xs text-text-muted">
      {remaining > 0
        ? `${usage.generationsUsed} of ${usage.generationsLimit} AI generations used this month`
        : `All ${usage.generationsLimit} AI generations for this month are used; more become available next month.`}
    </p>
  )
}

function quotaExhausted(err: unknown): boolean {
  return err instanceof ApiError && err.status === 402
}

/**
 * AI Content Tools (Implementation_Plan.md Phase 4, Module 6), wired into the Admin Catalog
 * product form. Auto-tag and SEO metadata are pure suggestions: nothing here saves them to the
 * product directly, matching the plan's "never silently overwrite merchant data" - applying a
 * suggestion only fills the form fields above, and the merchant still has to press Save.
 */
export function AiToolsPanel({ storeId, productId, onApplyDescription, onApplyCategoryAndTags, onApplySeo }: AiToolsPanelProps) {
  const [usage, setUsage] = useState<AiUsageQuota | null>(null)
  const [draft, setDraft] = useState<AiDescriptionDraft | null>(null)
  const [draftText, setDraftText] = useState('')
  const [reviewSummary, setReviewSummary] = useState<ReviewSummaryStatus | null>(null)
  const [tagSuggestion, setTagSuggestion] = useState<AutoTagSuggestion | null>(null)
  const [seoSuggestion, setSeoSuggestion] = useState<SeoMetadataSuggestion | null>(null)
  const [channel, setChannel] = useState<MarketingChannel>('social_post')
  const [tone, setTone] = useState<MarketingTone>('friendly')
  const [notes, setNotes] = useState('')
  const [copyText, setCopyText] = useState<string | null>(null)
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  const [limitError, setLimitError] = useState<unknown>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const toast = useToast()

  useEffect(() => {
    let cancelled = false
    Promise.all([aiUsageApi.get(storeId), aiDescriptionApi.get(storeId, productId), aiReviewSummaryApi.get(storeId, productId)])
      .then(([u, d, s]) => {
        if (cancelled) return
        setUsage(u)
        setDraft(d)
        setDraftText(d?.content ?? '')
        setReviewSummary(s)
      })
      .catch((e) => !cancelled && setError(errorMessage(e)))
      .finally(() => !cancelled && setLoaded(true))
    return () => {
      cancelled = true
    }
  }, [storeId, productId])

  async function run<T>(name: string, action: () => Promise<T>): Promise<T | undefined> {
    setBusy(name)
    setError(null)
    setLimitError(null)
    try {
      const result = await action()
      const fresh = await aiUsageApi.get(storeId)
      setUsage(fresh)
      return result
    } catch (e) {
      // A used-up allowance is a 402 carrying an upgrade hint: show that, not a bare error.
      if (quotaExhausted(e) && upgradeHintOf(e)) setLimitError(e)
      else {
        setError(errorMessage(e))
        // The notice with the reason sits at the top of a long panel, out of sight of a button further
        // down (the marketing copy). The toast points to it rather than repeating it.
        toast.error('That did not work. The reason is at the top of the AI tools.')
      }
      return undefined
    } finally {
      setBusy(null)
    }
  }

  async function handleGenerate() {
    const result = await run('generate', () => aiDescriptionApi.generate(storeId, productId))
    if (result) {
      setDraft(result)
      setDraftText(result.content)
    }
  }
  async function handleRegenerate() {
    const result = await run('regenerate', () => aiDescriptionApi.regenerate(storeId, productId))
    if (result) {
      setDraft(result)
      setDraftText(result.content)
    }
  }
  async function handleSaveEdit() {
    const result = await run('save-edit', () => aiDescriptionApi.update(storeId, productId, draftText))
    if (result) setDraft(result)
  }
  async function handlePublish() {
    const result = await run('publish', () => aiDescriptionApi.publish(storeId, productId))
    if (result) {
      onApplyDescription(result.description)
      setDraft((d) => (d ? { ...d, status: 'published' } : d))
    }
  }
  async function handleAutoTag() {
    const result = await run('auto-tag', () => aiSuggestionsApi.autoTag(storeId, productId))
    if (result) setTagSuggestion(result)
  }
  async function handleSeoMetadata() {
    const result = await run('seo', () => aiSuggestionsApi.seoMetadata(storeId, productId))
    if (result) setSeoSuggestion(result)
  }
  async function handleSummarizeReviews() {
    const result = await run('summarize', () => aiReviewSummaryApi.generate(storeId, productId))
    if (result) setReviewSummary(result)
  }

  async function handleMarketingCopy() {
    setCopied(null)
    const result = await run('marketing', () => aiMarketingApi.generate(storeId, productId, { channel, tone, ...(notes.trim() ? { notes: notes.trim() } : {}) }))
    if (result) setCopyText(result.text)
  }
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(copyText ?? '')
      setCopied('yes')
    } catch {
      // Clipboard access can be blocked (insecure page, denied permission): the text is selectable, so say so.
      setCopied('failed')
    }
  }

  if (!loaded) return <p className="text-xs text-text-muted">Loading AI tools…</p>

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight">AI tools</h2>
        <QuotaLine usage={usage} />
      </div>
      {error && <Alert>{error}</Alert>}
      <UpgradeNotice error={limitError} />

      {/* ---- Description ---- */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-text-secondary">Description</span>
          {draft && <Badge tone={draft.status === 'published' ? 'success' : 'ai'}>{draft.status}</Badge>}
        </div>
        {!draft ? (
          <Button type="button" variant="secondary" className="h-9 self-start px-4 text-xs" disabled={busy !== null} onClick={() => void handleGenerate()}>
            {busy === 'generate' ? 'Generating…' : 'Generate description with AI'}
          </Button>
        ) : (
          <div className="flex flex-col gap-2">
            <textarea
              aria-label="AI description draft"
              rows={3}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="rounded-control border border-border-input bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" className="h-9 px-3 text-xs" disabled={busy !== null || draftText === draft.content} onClick={() => void handleSaveEdit()}>
                {busy === 'save-edit' ? 'Saving…' : 'Save edit'}
              </Button>
              <Button type="button" variant="secondary" className="h-9 px-3 text-xs" disabled={busy !== null} onClick={() => void handleRegenerate()}>
                {busy === 'regenerate' ? 'Regenerating…' : 'Regenerate'}
              </Button>
              <Button type="button" className="h-9 px-3 text-xs" disabled={busy !== null} onClick={() => void handlePublish()}>
                {busy === 'publish' ? 'Publishing…' : 'Publish to product'}
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* ---- Review summary ---- */}
      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-text-secondary">Review summary</span>
        {reviewSummary?.summary && <p className="text-sm text-text-secondary">{reviewSummary.summary.text}</p>}
        {reviewSummary?.stale && <p className="text-xs text-warning">New reviews have come in since this summary; regenerating will bring it up to date.</p>}
        {reviewSummary?.currentReviewCount === 0 ? (
          <p className="text-xs text-text-muted">This product has no published reviews yet.</p>
        ) : (
          <Button type="button" variant="secondary" className="h-9 self-start px-4 text-xs" disabled={busy !== null} onClick={() => void handleSummarizeReviews()}>
            {busy === 'summarize' ? 'Summarizing…' : reviewSummary?.summary ? 'Regenerate summary' : 'Summarize reviews'}
          </Button>
        )}
      </section>

      {/* ---- Auto-tag ---- */}
      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-text-secondary">Category &amp; tags</span>
        <Button type="button" variant="secondary" className="h-9 self-start px-4 text-xs" disabled={busy !== null} onClick={() => void handleAutoTag()}>
          {busy === 'auto-tag' ? 'Thinking…' : 'Suggest category & tags'}
        </Button>
        {tagSuggestion && (
          <div className="flex flex-wrap items-center gap-2 rounded-control border border-border bg-surface p-2.5 text-sm">
            <span>
              <strong>{tagSuggestion.category}</strong>, {tagSuggestion.tags.join(', ')}
            </span>
            <Button type="button" className="h-8 px-3 text-xs" onClick={() => onApplyCategoryAndTags(tagSuggestion.category, tagSuggestion.tags)}>
              Apply
            </Button>
          </div>
        )}
      </section>

      {/* ---- Marketing copy ---- */}
      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-text-secondary">Marketing copy</span>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Marketing channel" value={channel} onChange={(e) => setChannel(e.target.value as MarketingChannel)} className={fieldClass}>
            {CHANNELS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <select aria-label="Marketing tone" value={tone} onChange={(e) => setTone(e.target.value as MarketingTone)} className={fieldClass}>
            {TONES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <input
          aria-label="Offer details (optional)"
          placeholder="Offer to mention, e.g. 20% off this weekend (optional)"
          maxLength={200}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={`${fieldClass} w-full`}
        />
        <Button type="button" variant="secondary" className="h-9 self-start px-4 text-xs" disabled={busy !== null} onClick={() => void handleMarketingCopy()}>
          {busy === 'marketing' ? 'Writing…' : copyText ? 'Write another version' : 'Write marketing copy'}
        </Button>
        {copyText !== null && (
          <div className="flex flex-col gap-2">
            <textarea
              aria-label="Marketing copy result"
              rows={channel === 'email' ? 6 : 4}
              value={copyText}
              onChange={(e) => {
                setCopyText(e.target.value)
                setCopied(null)
              }}
              className="rounded-control border border-border-input bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30"
            />
            <div className="flex items-center gap-3">
              <Button type="button" className="h-8 px-3 text-xs" onClick={() => void handleCopy()}>
                Copy
              </Button>
              <span role="status" className="text-xs text-text-muted">
                {copied === 'yes' && 'Copied to the clipboard.'}
                {copied === 'failed' && 'Could not copy automatically; select the text and copy it.'}
                {copied === null && 'Not saved anywhere. Edit it, then copy it where you need it.'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* ---- SEO metadata ---- */}
      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-text-secondary">SEO metadata</span>
        <Button type="button" variant="secondary" className="h-9 self-start px-4 text-xs" disabled={busy !== null} onClick={() => void handleSeoMetadata()}>
          {busy === 'seo' ? 'Thinking…' : 'Generate SEO title & description'}
        </Button>
        {seoSuggestion && (
          <div className="flex flex-col gap-2 rounded-control border border-border bg-surface p-2.5 text-sm">
            <p>
              <strong>{seoSuggestion.seoTitle}</strong>
            </p>
            <p className="text-text-secondary">{seoSuggestion.seoDescription}</p>
            <Button type="button" className="h-8 self-start px-3 text-xs" onClick={() => onApplySeo(seoSuggestion.seoTitle, seoSuggestion.seoDescription)}>
              Apply
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}
