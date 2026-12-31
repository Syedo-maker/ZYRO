import { useEffect, useState, type FormEvent } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FIELD, Input } from '../../components/ui/Input'
import { useToast } from '../../components/ui/useToast'
import { categoriesApi } from '../../lib/categoriesApi'
import { currencySymbol } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { ownerCatalogApi, type BulkProducts, type BulkProductsResult } from '../../lib/productsApi'
import type { Category, OwnerProduct, ProductStatus } from '../../types/api'

type Change = 'status' | 'category' | 'add_tags' | 'remove_tags' | 'discount' | 'delete'
const CHANGES: { key: Change; label: string; title: string; button: string }[] = [
  { key: 'status', label: 'Set status', title: 'Set the status', button: 'Set status' },
  { key: 'category', label: 'Set category', title: 'Set the category', button: 'Set category' },
  { key: 'discount', label: 'Set discount', title: 'Set a discount', button: 'Set discount' },
  { key: 'add_tags', label: 'Add tags', title: 'Add tags', button: 'Add tags' },
  { key: 'remove_tags', label: 'Remove tags', title: 'Remove tags', button: 'Remove tags' },
  { key: 'delete', label: 'Delete', title: 'Delete products', button: 'Delete' },
]
const SELECT = `h-11 w-full border-border-input ${FIELD}`
const count = (n: number) => `${n} ${n === 1 ? 'product' : 'products'}`

/** One change to every chosen product. What could not be changed is listed with the reason. */
export function ProductsBulkBar({ storeId, currency, products, onDone, onClear }: { storeId: string; currency: string; products: OwnerProduct[]; onDone: () => void; onClear: () => void }) {
  const toast = useToast()
  const [open, setOpen] = useState<Change | null>(null)
  const [status, setStatus] = useState<ProductStatus>('active')
  const [categories, setCategories] = useState<Category[]>([])
  const [categoryId, setCategoryId] = useState('')
  const [words, setWords] = useState('')
  const [type, setType] = useState<'percent' | 'amount'>('percent')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<BulkProductsResult['failed']>([])
  const change = CHANGES.find((c) => c.key === open)

  useEffect(() => {
    if (open === 'category') categoriesApi.list(storeId).then((c) => setCategories(c.filter((x) => x.active))).catch((e) => setError(errorMessage(e)))
  }, [open, storeId])

  function input(): BulkProducts {
    const ids = products.map((p) => p.id)
    switch (open!) {
      case 'status': return { action: 'status', ids, status }
      case 'category': return { action: 'category', ids, categoryId }
      case 'discount': return { action: 'discount', ids, type, value: Number(value) || 0 }
      case 'delete': return { action: 'delete', ids }
      default: return { action: open as 'add_tags' | 'remove_tags', ids, tags: words.split(',').map((t) => t.trim()).filter(Boolean) }
    }
  }
  async function run(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await ownerCatalogApi.bulk(storeId, input())
      if (r.changed > 0) toast.success(`${count(r.changed)} ${open === 'delete' ? 'deleted' : 'changed'}.`)
      setFailed(r.failed)
      if (r.failed.length === 0) {
        setOpen(null)
        onDone()
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  function close() {
    const changed = failed.length > 0
    setOpen(null)
    setFailed([])
    setError(null)
    setWords('')
    setValue('')
    if (changed) onDone()
  }

  return (
    <div role="group" aria-label="Chosen products" className="flex flex-wrap items-center gap-2 border-b border-border p-3">
      <span className="mr-2 pl-1 text-sm font-medium" aria-live="polite">{count(products.length)} chosen</span>
      {CHANGES.map((c) => <Button key={c.key} variant={c.key === 'delete' ? 'danger' : 'secondary'} onClick={() => setOpen(c.key)}>{c.label}</Button>)}
      <Button variant="ghost" onClick={onClear}>Clear</Button>

      <Dialog open={open !== null} onClose={close} title={open === 'delete' ? `Delete ${count(products.length)}?` : (change?.title ?? '')}>
        {failed.length > 0 ? (
          <div className="flex flex-col gap-4 text-sm">
            <p>{count(failed.length)} could not be changed:</p>
            <ul role="list" className="flex max-h-60 flex-col gap-2 overflow-y-auto">
              {failed.map((f) => <li key={f.id}><span className="font-medium">{f.title}</span>: {f.problem}</li>)}
            </ul>
            <Button variant="secondary" className="self-end" onClick={close}>Close</Button>
          </div>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={(e) => void run(e)}>
            {open === 'status' && (
              <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as ProductStatus)} className={SELECT}>
                <option value="active">Active: for sale</option>
                <option value="draft">Draft: only your team sees it</option>
                <option value="archived">Archived: off sale</option>
              </select>
            )}
            {open === 'category' && (
              <select aria-label="Category" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={SELECT}>
                <option value="" disabled>Choose a category</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            {(open === 'add_tags' || open === 'remove_tags') && <Input id="bulk-tags" label="Tags, with commas between them" required value={words} onChange={(e) => setWords(e.target.value)} />}
            {open === 'discount' && (
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1"><Input id="bulk-discount" label="Discount (0 takes it off)" type="number" min={0} step="0.01" inputMode="decimal" required value={value} onChange={(e) => setValue(e.target.value)} /></div>
                <select aria-label="Discount in" value={type} onChange={(e) => setType(e.target.value as typeof type)} className={`h-11 border-border-input ${FIELD}`}>
                  <option value="percent">%</option>
                  <option value="amount">{currencySymbol(currency)}</option>
                </select>
              </div>
            )}
            {open === 'delete' && <p className="text-sm text-text-secondary">Past orders keep them, but this cannot be undone. To take them off sale for now, set their status to Archived.</p>}
            {error && <Alert>{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
              <Button type="submit" variant={open === 'delete' ? 'danger' : 'primary'} loading={busy}>{change?.button}</Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  )
}
