import { useEffect, useRef, useState, type FormEvent } from 'react'
import { smallPhoto } from '../../components/storefront/ProductPhoto'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ImageIcon, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { PageHeader, Panel } from '../../components/page/PageHeader'
import { Picker } from '../../components/page/Picker'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FIELD, Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { UploadsDemoNotice } from '../../components/ui/UploadsDemoNotice'
import { useToast } from '../../components/ui/useToast'
import { categoriesApi } from '../../lib/categoriesApi'
import { errorMessage } from '../../lib/ordersApi'
import { collectionsApi, ownerCatalogApi, uploadsApi } from '../../lib/productsApi'
import type { Category, CollectionField, OwnerCollection } from '../../types/api'
import { NeedsPermission } from './NeedsPermission'

const FIELDS: { value: CollectionField; label: string }[] = [
  { value: 'category', label: 'Category is' },
  { value: 'tag', label: 'Tag is' },
  { value: 'title', label: 'Title contains' },
  { value: 'price_below', label: 'Price is below' },
  { value: 'price_above', label: 'Price is above' },
  { value: 'discounted', label: 'Has a discount' },
]
const SHOWN = 20
const SELECT = `h-11 min-w-0 border-border-input ${FIELD}`
interface Rule { key: number; field: CollectionField; value: string }
let nextKey = 0
const newRule = (field: CollectionField = 'category', value = ''): Rule => ({ key: nextKey++, field, value })

function CollectionForm({ storeId, initial }: { storeId: string; initial: OwnerCollection | null }) {
  const { activeStore } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [image, setImage] = useState(initial?.ownImage ?? null)
  const [visible, setVisible] = useState(initial?.visible ?? true)
  const [kind, setKind] = useState(initial?.kind ?? 'chosen')
  const [products, setProducts] = useState(initial?.products ?? [])
  const [all, setAll] = useState(false)
  const [match, setMatch] = useState(initial?.match ?? 'all')
  const [rules, setRules] = useState<Rule[]>(() => (initial?.rules.length ? initial.rules.map((r) => newRule(r.field, r.value ?? '')) : [newRule()]))
  const [categories, setCategories] = useState<Category[]>([])
  const [busy, setBusy] = useState<'save' | 'upload' | 'delete' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    categoriesApi.list(storeId).then(setCategories).catch(() => undefined)
  }, [storeId])

  const setRule = (key: number, change: Partial<Rule>) => setRules((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)))

  async function run(what: NonNullable<typeof busy>, action: () => Promise<void>) {
    setBusy(what)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const save = (e: FormEvent) => {
    e.preventDefault()
    void run('save', async () => {
      const body = {
        title: title.trim(),
        description: description.trim(),
        image,
        visible,
        kind,
        productIds: products.map((p) => p.id),
        match,
        rules: kind === 'rules' ? rules.map((r) => ({ field: r.field, value: r.field === 'discounted' ? null : r.value.trim() })) : [],
      }
      const saved = initial ? await collectionsApi.update(storeId, initial.id, body) : await collectionsApi.create(storeId, body)
      toast.success(`Saved. ${saved.productCount} ${saved.productCount === 1 ? 'product is' : 'products are'} in it now.`)
      navigate('/admin/collections')
    })
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      <PageHeader title={initial ? initial.title : 'Create collection'}>
        {initial?.visible && initial.productCount > 0 && <Link to={`/store/${activeStore?.slug}/products?collection=${initial.id}`} className={buttonStyles({ variant: 'secondary' })}>View in shop</Link>}
        {initial && <Button type="button" variant="danger" onClick={() => setDeleting(true)}>Delete</Button>}
        <Button type="submit" loading={busy === 'save'} disabled={busy !== null}>Save</Button>
      </PageHeader>
      {error && <Alert>{error}</Alert>}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Details">
            <div className="flex flex-col gap-5">
              <Input id="collection-title" label="Name" required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
              <div className="flex flex-col gap-1.5">
                <label htmlFor="collection-description" className="text-sm font-medium">Description (optional)</label>
                <textarea id="collection-description" rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} className={`border-border-input py-2.5 ${FIELD}`} />
              </div>
            </div>
          </Panel>

          <Panel title="Products">
            <fieldset className="mb-5 flex flex-wrap gap-x-6 gap-y-1">
              <legend className="sr-only">How products get in</legend>
              {([['chosen', 'Choose them by hand'], ['rules', 'Add them by rule']] as const).map(([value, label]) => (
                <label key={value} className="flex min-h-11 items-center gap-2.5 text-sm">
                  <input type="radio" name="kind" checked={kind === value} onChange={() => setKind(value)} className="h-4 w-4 accent-brand-ink" />
                  {label}
                </label>
              ))}
            </fieldset>

            {kind === 'chosen' ? (
              <>
                <Picker
                  label="Add a product"
                  placeholder="Search by name"
                  nothing="No product matches."
                  search={(q) => ownerCatalogApi.list(storeId, { q, limit: 8 }).then((r) => r.data)}
                  row={(p) => <span className="min-w-0 flex-1 truncate">{p.title}</span>}
                  onPick={(p) => setProducts((ps) => (ps.some((x) => x.id === p.id) ? ps : [{ id: p.id, title: p.title, image: p.images[0] ?? null }, ...ps]))}
                />
                {products.length > 0 && (
                  <ul role="list" aria-label="Chosen products" className="mt-4 flex flex-col divide-y divide-border text-sm">
                    {(all ? products : products.slice(0, SHOWN)).map((p) => (
                      <li key={p.id} className="flex min-h-14 items-center gap-3 py-2">
                        <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md bg-subtle text-text-muted">
                          {p.image ? <img src={smallPhoto(p.image)} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageIcon aria-hidden="true" className="h-4 w-4" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{p.title}</span>
                        <button type="button" aria-label={`Remove ${p.title}`} onClick={() => setProducts((ps) => ps.filter((x) => x.id !== p.id))} className={rowActionStyles()}>Remove</button>
                      </li>
                    ))}
                  </ul>
                )}
                {!all && products.length > SHOWN && <Button type="button" variant="secondary" className="mt-3" onClick={() => setAll(true)}>Show {products.length - SHOWN} more</Button>}
              </>
            ) : (
              <div className="flex flex-col gap-3">
                {rules.length > 1 && (
                  <label className="flex flex-wrap items-center gap-2 text-sm">
                    Products must match
                    <select value={match} onChange={(e) => setMatch(e.target.value as typeof match)} className={SELECT}>
                      <option value="all">every rule</option>
                      <option value="any">any rule</option>
                    </select>
                  </label>
                )}
                <ul role="list" className="flex flex-col gap-3">
                  {rules.map((r, i) => (
                    <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.75rem] gap-2">
                      <select aria-label={`Rule ${i + 1}`} value={r.field} onChange={(e) => setRule(r.key, { field: e.target.value as CollectionField, value: '' })} className={`${SELECT} ${r.field === 'discounted' ? 'col-span-2' : ''}`}>
                        {FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                      </select>
                      {r.field === 'discounted' ? null : r.field === 'category' ? (
                        <select aria-label={`Rule ${i + 1} category`} required value={r.value} onChange={(e) => setRule(r.key, { value: e.target.value })} className={SELECT}>
                          <option value="" disabled>Choose a category</option>
                          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      ) : (
                        <input aria-label={`Rule ${i + 1} value`} required maxLength={100} {...(r.field.startsWith('price') ? { type: 'number', min: 0, step: '0.01', inputMode: 'decimal' as const } : {})} value={r.value} onChange={(e) => setRule(r.key, { value: e.target.value })} className={SELECT} />
                      )}
                      {rules.length > 1 && (
                        <button type="button" aria-label={`Remove rule ${i + 1}`} onClick={() => setRules((rs) => rs.filter((x) => x.key !== r.key))} className="grid h-11 w-11 place-items-center rounded-full text-text-secondary hover:bg-subtle hover:text-danger">
                          <X aria-hidden="true" className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {rules.length < 10 && <Button type="button" variant="secondary" className="self-start" onClick={() => setRules((rs) => [...rs, newRule()])}>Add rule</Button>}
              </div>
            )}
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="In your shop">
            <label className="flex min-h-11 items-center gap-2.5 text-sm">
              <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="h-4 w-4 accent-brand-ink" />
              Show it to shoppers
            </label>
          </Panel>
          <Panel title="Picture">
            {image && <img src={image} alt="" className="mb-4 aspect-[4/3] w-full rounded-lg object-cover" />}
            {!image && <p className="mb-4 text-sm text-text-secondary">Without one, a product&rsquo;s picture is used.</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" loading={busy === 'upload'} disabled={busy !== null} onClick={() => file.current?.click()}>{image ? 'Change picture' : 'Add picture'}</Button>
              {image && <Button type="button" variant="ghost" onClick={() => setImage(null)}>Remove</Button>}
            </div>
            <input
              ref={file}
              type="file"
              hidden
              aria-label="Collection picture file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const chosen = e.target.files?.[0]
                e.target.value = ''
                if (chosen) void run('upload', async () => setImage(await uploadsApi.uploadImage(storeId, chosen)))
              }}
            />
            <UploadsDemoNotice />
          </Panel>
        </div>
      </div>

      {initial && (
        <Dialog open={deleting} onClose={() => setDeleting(false)} title={`Delete "${initial.title}"?`}>
          <p className="text-text-secondary">Its products stay in your shop.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeleting(false)} disabled={busy !== null}>Keep collection</Button>
            <Button
              type="button"
              variant="danger"
              loading={busy === 'delete'}
              onClick={() => void run('delete', async () => {
                await collectionsApi.remove(storeId, initial.id)
                toast.success(`Deleted "${initial.title}".`)
                navigate('/admin/collections')
              })}
            >
              Delete
            </Button>
          </div>
        </Dialog>
      )}
    </form>
  )
}

function CollectionContent() {
  const storeId = useAuth().activeStore!.id
  const { collectionId } = useParams()
  /** Undefined while loading; null for a new one. */
  const [collection, setCollection] = useState<OwnerCollection | null | undefined>(collectionId ? undefined : null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!collectionId) return setCollection(null)
    let current = true
    setCollection(undefined)
    setError(null)
    collectionsApi.get(storeId, collectionId).then((c) => current && setCollection(c)).catch((e) => current && setError((e as { status?: number }).status === 404 ? 'It may have been deleted.' : errorMessage(e)))
    return () => {
      current = false
    }
  }, [storeId, collectionId])

  if (error) return <div className="flex flex-col gap-2"><PageHeader title="Collection not found" /><p className="text-text-secondary">{error}</p></div>
  if (collection === undefined) return <div className="flex justify-center py-16"><Spinner label="Loading collection" /></div>
  return <CollectionForm key={collection?.id ?? 'new'} storeId={storeId} initial={collection} />
}

export function CollectionPage() {
  return (
    <NeedsPermission permission="products_write" title="Collection" what="Collections need the Products permission">
      <CollectionContent />
    </NeedsPermission>
  )
}
