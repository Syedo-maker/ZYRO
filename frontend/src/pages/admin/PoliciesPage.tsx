import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SaveBar } from '../../components/page/SaveBar'
import { Alert } from '../../components/ui/Alert'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { FIELD } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { errorMessage } from '../../lib/ordersApi'
import { POLICY_KINDS, POLICY_TITLES, policiesApi, type PolicyKind } from '../../lib/policiesApi'
import { POLICY_TEMPLATES, isStillTemplate } from '../../lib/policyTemplates'
import { OwnerOnly } from './OwnerOnly'

type Texts = Record<PolicyKind, string>

function PoliciesForm({ storeId, slug, shopName }: { storeId: string; slug: string; shopName: string }) {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const kind = POLICY_KINDS.find((k) => k === params.get('policy')) ?? POLICY_KINDS[0]
  const [saved, setSaved] = useState<Texts | null>(null)
  const [texts, setTexts] = useState<Texts | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { policies } = await policiesApi.list(storeId)
    const now = Object.fromEntries(POLICY_KINDS.map((k) => [k, policies.find((p) => p.kind === k)?.body ?? ''])) as Texts
    setSaved(now)
    setTexts(now)
  }, [storeId])
  useEffect(() => {
    load().catch((e) => setError(errorMessage(e, 'Could not load your policies.')))
  }, [load])

  if (!saved || !texts) return error ? <Alert>{error}</Alert> : <Spinner label="Loading your policies" />

  const text = texts[kind]
  const changed = POLICY_KINDS.filter((k) => texts[k].trim() !== saved[k].trim())

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!texts) return
    setBusy(true)
    setError(null)
    try {
      for (const k of changed) {
        await policiesApi.set(storeId, k, texts[k])
        setSaved((s) => s && { ...s, [k]: texts[k] })
      }
      await load()
      toast.success('Policies saved')
    } catch (err) {
      setError(errorMessage(err, 'Could not save your policies.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Policy" className="flex flex-wrap gap-2">
          {POLICY_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={k === kind}
              onClick={() => setParams({ policy: k }, { replace: true })}
              className={`min-h-11 rounded-full border px-4 text-sm font-semibold lg:min-h-9 ${k === kind ? 'border-brand bg-brand text-on-brand' : 'border-border-input text-text-secondary hover:text-text'}`}
            >
              {POLICY_TITLES[k]}
            </button>
          ))}
        </div>
        {POLICY_KINDS.some((k) => saved[k]) && <Link to={`/store/${slug}/policies`} className={rowActionStyles()}>View on your shop</Link>}
      </div>

      <textarea
        aria-label={POLICY_TITLES[kind]}
        rows={16}
        maxLength={20000}
        value={text}
        onChange={(e) => setTexts({ ...texts, [kind]: e.target.value })}
        placeholder="Not shown on your shop until you write it."
        className={`border-border-input py-3 leading-relaxed ${FIELD}`}
      />
      {!text.trim() && (
        <Button type="button" variant="secondary" className="self-start" onClick={() => setTexts({ ...texts, [kind]: POLICY_TEMPLATES[kind](shopName) })}>
          Start from a template
        </Button>
      )}
      {text.trim() && isStillTemplate(text) && <Alert tone="info">Fill in the [brackets] and delete the first line. Customers see exactly what is written here.</Alert>}

      <SaveBar changed={changed.length > 0} busy={busy} error={error} onDiscard={() => { setTexts(saved); setError(null) }} />
    </form>
  )
}

/** The shop's own policies. Its footer links to the ones that are written. */
export function PoliciesPage() {
  return <OwnerOnly title="Policies">{(shop) => <PoliciesForm key={shop.id} storeId={shop.id} slug={shop.slug} shopName={shop.name} />}</OwnerOnly>
}
