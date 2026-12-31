import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Plus, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { FIELD, Input } from '../../components/ui/Input'
import { uploadsApi } from '../../lib/productsApi'
import { upgradeHintOf } from '../../lib/billingApi'
import { UpgradeNotice } from '../../components/billing/UpgradeNotice'
import { AiToolsPanel } from './AiToolsPanel'
import { WriteWithAi } from './WriteWithAi'
import { categoriesApi } from '../../lib/categoriesApi'
import { currencySymbol, formatMoney } from '../../lib/format'
import { percentLabel, pricesFromForm, switchDiscountMode, type DiscountSwitchMemo, type DiscountType } from '../../lib/prices'
import { lowestPrice, matrixInput, matrixOf, matrixProblem, setRow, variantsOf, type VariantRow } from '../../lib/variants'
import { Panel } from '../../components/page/PageHeader'
import { StockStepper } from './StockStepper'
import { VariantsEditor } from './VariantsEditor'
import type { Category, OwnerProduct, ProductInput, ProductStatus } from '../../types/api'
import type { ScoutPrefill } from '../../lib/productScoutApi'
import { Alert } from '../../components/ui/Alert'
import { UploadsDemoNotice } from '../../components/ui/UploadsDemoNotice'

/** The same comparison the server makes: case and spacing do not make two category names different. */
const STATUSES: { value: ProductStatus; label: string; what: string }[] = [
  { value: 'active', label: 'Active', what: 'For sale in your shop and at the register.' },
  { value: 'draft', label: 'Draft', what: 'Only your team can see it.' },
  { value: 'archived', label: 'Archived', what: 'Off sale. Its orders and reports stay.' },
]

const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()

interface ProductFormProps {
  storeId: string
  /** The store's currency, for the "customers pay" line under the prices. */
  currency: string
  /** Present when editing; absent when creating. */
  initial?: OwnerProduct
  /** A new product started from Product Scout's "Add to my store": name, category and a draft description. */
  prefill?: ScoutPrefill
  onSubmit: (input: ProductInput) => Promise<void>
  onCancel: () => void
}

export function ProductForm({ storeId, currency, initial, prefill, onSubmit, onCancel }: ProductFormProps) {
  const [title, setTitle] = useState(initial?.title ?? prefill?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? prefill?.description ?? '')
  // The three prices (the product-listing change): the owner types the actual price (MRP)
  // and, optionally, a discount in money or as a percentage; the selling price customers pay is MRP
  // minus the discount, worked out as they type (lib/prices.ts, the server's rule) and shown as the
  // third, read-only field.
  // Prices, stock and SKU are kept per variant; a product without options is a single one of them.
  const [matrix, setMatrix] = useState(() => matrixOf(initial))
  const hasOptions = matrix.options.length > 0
  const own = matrix.rows[''] ?? { price: '', cost: '', sku: '', stock: '' }
  const setOwn = (changes: Partial<VariantRow>) => setMatrix((m) => setRow(m, '', changes))
  const lowest = lowestPrice(matrix)
  const actualPrice = hasOptions ? (lowest > 0 ? String(lowest) : '') : own.price
  const pricesVary = hasOptions && variantsOf(matrix).some((v) => Number(v.row.price) !== lowest)
  const [discountType, setDiscountType] = useState<DiscountType>(initial?.discountType ?? 'amount')
  const [discountValue, setDiscountValue] = useState(initial?.discountValue != null ? String(initial.discountValue) : '')
  const [switchMemo, setSwitchMemo] = useState<DiscountSwitchMemo | null>(null)
  const { prices: preview, problem: priceProblem } = pricesFromForm(actualPrice, discountType, discountValue)
  function switchDiscount(to: DiscountType) {
    const next = switchDiscountMode(actualPrice, discountValue, discountType, to, switchMemo)
    setDiscountType(to)
    setDiscountValue(next.text)
    setSwitchMemo(next.memo)
  }
  const [status, setStatus] = useState<ProductStatus>(initial?.status ?? 'active')
  // Chosen from the store's own categories, never typed (the product-listing change).
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '')
  const [categoryHint, setCategoryHint] = useState<string | null>(null)
  useEffect(() => {
    categoriesApi
      .list(storeId)
      .then((list) => {
        setCategories(list)
        // A product listed before categories existed: pick its category by name, if it has one.
        if (initial && !initial.categoryId) {
          const match = list.find((c) => c.active && sameName(c.name, initial.category))
          if (match) setCategoryId(match.id)
        }
        // A Product Scout suggestion: its category when the store has it.
        if (!initial && prefill) {
          const match = list.find((c) => c.active && sameName(c.name, prefill.categoryName))
          if (match) setCategoryId(match.id)
        }
      })
      .catch(() => setCategories([]))
  }, [storeId, initial, prefill])
  // The suggested category, when the store does not have it yet: offered, created only on a click.
  const missingCategory =
    !initial && prefill && categories !== null && !categories.some((c) => c.active && sameName(c.name, prefill.categoryName)) ? prefill.categoryName : null
  const [creatingCategory, setCreatingCategory] = useState(false)
  async function createSuggestedCategory() {
    if (!missingCategory) return
    setCreatingCategory(true)
    try {
      const made = await categoriesApi.create(storeId, missingCategory)
      setCategories(await categoriesApi.list(storeId))
      setCategoryId(made.id)
    } catch (err) {
      setCategoryHint((err as { detail?: string }).detail ?? `Could not create "${missingCategory}".`)
    } finally {
      setCreatingCategory(false)
    }
  }
  const elsewhere = Object.fromEntries((initial?.variants ?? []).map((v) => [v.id, v.stockElsewhere]))
  const chosenCategory = categories?.find((c) => c.id === categoryId)
  const [taxable, setTaxable] = useState(initial?.taxable ?? true)
  const [images, setImages] = useState<string[]>(initial?.images ?? [])
  const [tags, setTags] = useState((initial?.tags ?? []).join(', '))
  const tagList = tags.split(',').map((t) => t.trim()).filter(Boolean)
  const [seoTitle, setSeoTitle] = useState(initial?.seoTitle ?? '')
  const [seoDescription, setSeoDescription] = useState(initial?.seoDescription ?? '')
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [limitError, setLimitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const url = await uploadsApi.uploadImage(storeId, file)
      setImages((prev) => [...prev, url])
    } catch {
      setError('Image upload failed: only JPEG/PNG/WebP up to 5MB are accepted.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLimitError(null)
    const optionProblem = matrixProblem(matrix)
    if (optionProblem) {
      setError(`${optionProblem}.`)
      return
    }
    if (priceProblem) {
      setError(`${priceProblem}.`)
      return
    }
    // With no categories the list is replaced by a link, so nothing stops the save: say what is missing.
    if (!categoryId) {
      setError(
        categories?.some((c) => c.active)
          ? 'Choose a category for this product.'
          : 'Your shop has no categories yet. Create a category first, then save the product.'
      )
      return
    }
    setSubmitting(true)
    try {
      await onSubmit({
        title,
        description,
        status,
        ...matrixInput(matrix),
        // Empty or 0 means no discount; on an edit that removes one the product had.
        ...(preview?.discount
          ? { discountType: preview.discount.type, discountValue: preview.discount.value }
          : { discountType: null, discountValue: null }),
        taxable,
        categoryId,
        images,
        tags: tagList,
        // Empty text, not left out: left out would keep what was there.
        seoTitle: seoTitle.trim(),
        seoDescription: seoDescription.trim(),
      })
    } catch (err) {
      if (upgradeHintOf(err)) {
        // The plan's product limit: show what to do about it instead of a vague "could not save".
        setLimitError(err)
      } else {
        // A refused field (status 400) comes with a plain sentence naming it and what is wrong: show it.
        const { status, detail = '' } = err as { status?: number; detail?: string }
        setError(
          status === 400 && detail
            ? /[.!?]$/.test(detail) ? detail : `${detail}.`
            : 'Could not save this product. Please check the fields and try again.'
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  const activeCategories = categories?.filter((c) => c.active) ?? []

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      {prefill && !initial && (
        <Alert tone="info">
          Started from a trending product. Check the name and description, and set your price.
        </Alert>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Details">
            <div className="flex flex-col gap-5">
              {/* Issue 1: offered only when adding a product. An existing product already has a listing, and
                  the AI tools panel below it handles rewriting one. */}
              {!initial && (
                <WriteWithAi
                  storeId={storeId}
                  draft={{
                    title: title.trim() || undefined,
                    category: chosenCategory?.name,
                    description: description.trim() || undefined,
                    tags: tagList,
                    price: preview?.sale,
                  }}
                  onUse={(idea) => {
                    setTitle(idea.title)
                    setDescription(idea.description)
                  }}
                />
              )}
              <Input id="title" label="Title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
              <div className="flex flex-col gap-1.5">
                <label htmlFor="description" className="text-sm font-medium text-text">Description</label>
                <textarea id="description" rows={5} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} className={`border-border-input py-2.5 ${FIELD}`} />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-text">Images</span>
                <div className="flex flex-wrap gap-2">
                  {images.map((url, i) => (
                    <div key={url} className="relative h-24 w-24 overflow-hidden rounded-lg border border-border">
                      <img src={url} alt="" className="h-full w-full object-cover" />
                      <button type="button" aria-label="Remove image" onClick={() => setImages((prev) => prev.filter((u) => u !== url))} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-text text-bg">
                        <X aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                      {i === 0 ? (
                        <span className="absolute inset-x-0 bottom-0 bg-text py-0.5 text-center text-xs font-semibold text-bg">Main</span>
                      ) : (
                        <button type="button" onClick={() => setImages((prev) => [url, ...prev.filter((u) => u !== url)])} className="absolute inset-x-0 bottom-0 bg-bg/85 py-0.5 text-center text-xs font-semibold text-text">Make main</button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    aria-label={uploading ? 'Uploading image' : 'Add image'}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading || images.length >= 10}
                    className="grid h-24 w-24 place-items-center rounded-lg border border-dashed border-border-input text-text-secondary hover:bg-subtle disabled:opacity-50"
                  >
                    {uploading ? '…' : <Plus aria-hidden="true" className="h-5 w-5" />}
                  </button>
                  <input ref={fileInputRef} type="file" aria-label="Product image file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void handleFileSelected(e)} />
                </div>
                <UploadsDemoNotice />
              </div>
            </div>
          </Panel>

          <Panel title={hasOptions ? 'Discount' : 'Price and stock'}>
            <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
              {!hasOptions && (
                <Input
                  id="actualPrice"
                  type="number"
                  step="0.01"
                  min="0.01"
                  inputMode="decimal"
                  label="Price (MRP)"
                  required
                  value={own.price}
                  onChange={(e) => {
                    setOwn({ price: e.target.value })
                    setSwitchMemo(null)
                  }}
                />
              )}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="discountValue" className="text-sm font-medium text-text">Discount (optional)</label>
                <div className="flex gap-2">
                  <input
                    id="discountValue"
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    aria-describedby="price-preview"
                    aria-invalid={priceProblem !== null && discountValue.trim() !== '' ? true : undefined}
                    placeholder={discountType === 'percent' ? 'e.g. 15' : 'e.g. 200'}
                    value={discountValue}
                    onChange={(e) => {
                      setDiscountValue(e.target.value)
                      setSwitchMemo(null)
                    }}
                    className={`h-11 min-w-0 flex-1 border-border-input ${FIELD}`}
                  />
                  {/* Rs or %: switching converts the value (Rs 150 off a 1,000 MRP is 15%), and switching straight back restores it. */}
                  <div role="group" aria-label="Discount in" className="flex shrink-0 rounded-control border border-border-input p-0.5">
                    {(['amount', 'percent'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={discountType === t}
                        aria-label={t === 'amount' ? `Discount in ${currency}` : 'Discount in percent'}
                        onClick={() => switchDiscount(t)}
                        className={`h-9 min-w-11 rounded-lg px-3 text-sm font-semibold ${discountType === t ? 'bg-text text-bg' : 'text-text-secondary hover:text-text'}`}
                      >
                        {t === 'amount' ? currencySymbol(currency) : '%'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* What customers pay. Shown, never typed, so it cannot disagree with the other two. */}
              <div className={`flex flex-col gap-1.5 ${hasOptions ? '' : 'sm:col-span-2'}`}>
                <Input
                  id="sellingPrice"
                  label="Selling price (what customers pay)"
                  readOnly
                  aria-describedby="price-preview"
                  value={preview ? `${pricesVary ? 'From ' : ''}${formatMoney(preview.sale, currency)}` : ''}
                  placeholder="Fills in from the prices"
                  className="font-semibold"
                />
                <p id="price-preview" aria-live="polite" className={`text-xs ${priceProblem ? 'text-danger' : 'text-text-secondary'}`}>
                  {priceProblem
                    ? `${priceProblem}.`
                    : preview?.discount
                      ? `${formatMoney(preview.actual, currency)} minus ${
                          preview.discount.type === 'percent' ? `${percentLabel(preview.discount.value)}% (${formatMoney(preview.discountAmount, currency)})` : formatMoney(preview.discountAmount, currency)
                        }: customers pay ${formatMoney(preview.sale, currency)}.`
                      : preview
                        ? `No discount: customers pay the MRP, ${formatMoney(preview.sale, currency)}.`
                        : 'Leave the discount empty to sell at the MRP.'}
                </p>
              </div>

              {!hasOptions && (
                <>
                  <div>
                    <StockStepper id="stock" label="Stock" value={own.stock} onChange={(stock) => setOwn({ stock })} />
                    {!!initial?.stockElsewhere && <p className="mt-1.5 text-xs text-text-secondary">And {initial.stockElsewhere} at other locations.</p>}
                  </div>
                  <Input id="cost" type="number" step="0.01" min="0" inputMode="decimal" label="Cost (optional)" title="What you pay for one. Reports use it to work out your profit; customers never see it." value={own.cost} onChange={(e) => setOwn({ cost: e.target.value })} />
                  <Input id="sku" label="SKU (optional)" title="Unique in your shop. The register finds the product by it, so the number under its barcode works best." maxLength={100} value={own.sku} onChange={(e) => setOwn({ sku: e.target.value })} />
                </>
              )}
              <label className="flex min-h-11 items-center gap-2.5 self-end text-sm sm:col-span-2">
                <input type="checkbox" checked={taxable} onChange={(e) => setTaxable(e.target.checked)} className="h-4 w-4 accent-brand-ink" />
                Charge sales tax on this product
              </label>
            </div>
          </Panel>

          <Panel title="Options">
            {!hasOptions && <p className="-mt-2 mb-4 text-sm text-text-secondary">For a product sold in sizes, colours or other choices.</p>}
            <VariantsEditor matrix={matrix} images={images} elsewhere={elsewhere} onChange={setMatrix} />
          </Panel>

          <Panel title="Search results">
            <div className="flex flex-col gap-4">
              <Input id="seoTitle" label="Meta title (optional)" maxLength={70} placeholder={title} value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} />
              <Input id="seoDescription" label="Meta description (optional)" maxLength={160} value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} />
            </div>
          </Panel>

          {initial && (
            <AiToolsPanel
              storeId={storeId}
              productId={initial.id}
              onApplyDescription={(text) => setDescription(text)}
              onApplyCategoryAndTags={(suggestedCategory, suggestedTags) => {
                // The AI suggests a name; only one of the store's own active categories can be chosen.
                const match = categories?.find((c) => c.active && sameName(c.name, suggestedCategory))
                if (match) {
                  setCategoryId(match.id)
                  setCategoryHint(null)
                } else {
                  setCategoryHint(`The AI suggested "${suggestedCategory}", which is not one of your categories. Create it on the Categories page if you want it.`)
                }
                setTags(suggestedTags.join(', '))
              }}
              onApplySeo={(title, desc) => {
                setSeoTitle(title)
                setSeoDescription(desc)
              }}
            />
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Status">
            <select id="status" aria-label="Status" aria-describedby="status-note" value={status} onChange={(e) => setStatus(e.target.value as ProductStatus)} className={`h-11 w-full border-border-input ${FIELD}`}>
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            <p id="status-note" className="mt-2 text-sm text-text-secondary">{STATUSES.find((s) => s.value === status)!.what}</p>
          </Panel>

          <Panel title="Where it belongs">
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="category" className="text-sm font-medium text-text">Category</label>
                {categories !== null && activeCategories.length === 0 ? (
                  // Nothing to choose from yet: say what to do instead of showing an empty dropdown.
                  <p className="text-sm text-text-secondary">
                    You have no categories yet.{' '}
                    <Link to="/admin/categories" className="font-semibold text-brand-ink underline underline-offset-2">Create a category</Link>{' '}
                    first, then come back to add this product.
                  </p>
                ) : (
                  <select
                    id="category"
                    required
                    value={categoryId}
                    onChange={(e) => {
                      setCategoryId(e.target.value)
                      setCategoryHint(null)
                    }}
                    className={`h-11 w-full border-border-input ${FIELD}`}
                  >
                    <option value="" disabled>{categories === null ? 'Loading categories…' : 'Choose a category'}</option>
                    {(categories ?? [])
                      .filter((c) => c.active || c.id === categoryId)
                      .map((c) => (
                        // A disabled category stays visible for the product already in it, but cannot be saved.
                        <option key={c.id} value={c.id} disabled={!c.active}>{c.active ? c.name : `${c.name} (disabled)`}</option>
                      ))}
                  </select>
                )}
                {chosenCategory && !chosenCategory.active && (
                  <span className="text-xs text-text-secondary">
                    This category is disabled: this product can stay in it, but no other product can be added to it. Enable it on the Categories page to use it again.
                  </span>
                )}
                {missingCategory && (
                  <span className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                    “{missingCategory}” is not one of your categories yet.
                    <button type="button" onClick={() => void createSuggestedCategory()} disabled={creatingCategory} className="font-semibold text-brand-ink underline underline-offset-2">
                      {creatingCategory ? 'Creating…' : `Create “${missingCategory}”`}
                    </button>
                  </span>
                )}
                {categoryHint && <span className="text-xs text-text-secondary">{categoryHint}</span>}
              </div>
              <Input id="tags" label="Tags (comma-separated, optional)" placeholder="mug, ceramic, coffee" value={tags} onChange={(e) => setTags(e.target.value)} />
            </div>
          </Panel>
        </div>
      </div>

      {/* Always in reach on a long form; on a phone it sits above the bottom menu. */}
      <div className="sticky bottom-14 z-[var(--z-sticky)] -mx-4 flex flex-col gap-3 border-t border-border bg-bg px-4 py-3 lg:bottom-0 lg:mx-0 lg:px-0">
        {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
        <UpgradeNotice error={limitError} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
          {/* The category is picked from the loaded list, so a save before it arrives would be refused. */}
          <Button type="submit" className="min-w-28" disabled={submitting || uploading || categories === null}>
            {submitting ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
    </form>
  )
}
