import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { SaveBar } from '../../components/page/SaveBar'
import { Alert } from '../../components/ui/Alert'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FIELD, Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { errorMessage } from '../../lib/ordersApi'
import { siteApi, type PageInput, type ShopPage } from '../../lib/siteApi'
import { OwnerOnly } from './OwnerOnly'

/** A few lines to start from; the owner replaces the words in brackets. */
const STARTS: { title: string; body: string }[] = [
  { title: 'About us', body: '[Who you are and why you started.]\n\n# What we make\n\n[What is special about your products.]\n\n# Find us\n\n[Your address, phone or WhatsApp number.]' },
  { title: 'Questions', body: '# How long does delivery take?\n\n[Your answer.]\n\n# Can I return something?\n\n[Your answer.]\n\n# How do I pay?\n\n[Your answer.]' },
  { title: 'Size guide', body: 'Measure yourself, then choose the nearest size.\n\n# Small\n\n- Chest: [36 in]\n- Length: [27 in]\n\n# Medium\n\n- Chest: [38 in]\n- Length: [28 in]' },
]
const BLANK: PageInput = { title: '', body: '', visible: true }

function Editor({ storeId, slug, page, onSaved }: { storeId: string; slug: string; page: ShopPage | null; onSaved: (p: ShopPage) => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const start: PageInput = page ? { title: page.title, body: page.body, visible: page.visible } : BLANK
  const [form, setForm] = useState(start)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const set = (change: Partial<PageInput>) => setForm((f) => ({ ...f, ...change }))
  const changed = JSON.stringify(form) !== JSON.stringify(start)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(errorMessage(e, 'Could not save the page.'))
    } finally {
      setBusy(false)
      setDeleting(false)
    }
  }
  const save = () => run(async () => {
    const saved = page ? await siteApi.updatePage(storeId, page.id, form) : await siteApi.createPage(storeId, form)
    setForm({ title: saved.title, body: saved.body, visible: saved.visible })
    toast.success('Page saved', saved.visible ? { label: 'View', to: `/store/${slug}/pages/${saved.slug}` } : undefined)
    onSaved(saved)
  })
  const remove = () => run(async () => {
    await siteApi.removePage(storeId, page!.id)
    toast.success('Page deleted')
    navigate('/admin/pages', { replace: true })
  })

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save() }} className="flex flex-col gap-5">
      {!page && !changed && (
        <div role="group" aria-label="Start from" className="flex flex-wrap items-center gap-2">
          {STARTS.map((s) => <Button key={s.title} type="button" size="sm" variant="secondary" onClick={() => set(s)}>{s.title}</Button>)}
        </div>
      )}
      <Input id="page-title" label="Title" required maxLength={80} value={form.title} onChange={(e) => set({ title: e.target.value })} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="page-body" className="text-sm font-medium">Text</label>
        <textarea id="page-body" required rows={16} maxLength={20000} value={form.body} aria-describedby="page-body-help" onChange={(e) => set({ body: e.target.value })} className={`border-border-input py-3 leading-relaxed ${FIELD}`} />
        <p id="page-body-help" className="text-sm text-text-secondary">Start a line with # for a heading, or - for a list.</p>
      </div>
      {/\[[^\]]+\]/.test(form.body) && <Alert tone="info">Fill in the [brackets]. Customers see exactly what is written here.</Alert>}
      <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" checked={form.visible} onChange={(e) => set({ visible: e.target.checked })} className="h-4 w-4 accent-brand-ink" />
        Show in your shop
      </label>
      {page && (
        <div className="flex gap-6">
          {page.visible && <Link to={`/store/${slug}/pages/${page.slug}`} className={rowActionStyles()}>View page</Link>}
          <button type="button" onClick={() => setDeleting(true)} className={rowActionStyles('danger')}>Delete page</button>
        </div>
      )}
      <SaveBar changed={changed} busy={busy} error={error} onDiscard={() => { setForm(start); setError(null) }} />
      {deleting && (
        <Dialog open onClose={() => setDeleting(false)} title="Delete this page?">
          <p className="text-sm text-text-secondary">Links to it will stop working.</p>
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeleting(false)}>Close</Button>
            <Button type="button" variant="danger" loading={busy} onClick={() => void remove()}>Delete page</Button>
          </div>
        </Dialog>
      )}
    </form>
  )
}

function Loaded({ storeId, slug }: { storeId: string; slug: string }) {
  const { pageId } = useParams()
  const navigate = useNavigate()
  const [page, setPage] = useState<ShopPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const have = page?.id
  useEffect(() => {
    // One just created is already here.
    if (pageId && have !== pageId) siteApi.page(storeId, pageId).then(setPage).catch((e) => setError(errorMessage(e)))
  }, [storeId, pageId, have])

  if (error) return <Alert>{error}</Alert>
  if (pageId && page?.id !== pageId) return <Spinner label="Loading the page" />
  return (
    <Editor
      storeId={storeId}
      slug={slug}
      page={page}
      onSaved={(p) => {
        setPage(p)
        if (!pageId) navigate(`/admin/pages/${p.id}`, { replace: true })
      }}
    />
  )
}

/** Writing one page of the shop. */
export function PageEditorPage() {
  const { pageId } = useParams()
  return <OwnerOnly title={pageId ? 'Edit page' : 'Write page'}>{(shop) => <Loaded key={shop.id} storeId={shop.id} slug={shop.slug} />}</OwnerOnly>
}
