import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { PageHeader } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { errorMessage } from '../../lib/ordersApi'
import type { ScoutPrefill } from '../../lib/productScoutApi'
import { ownerCatalogApi, productsApi } from '../../lib/productsApi'
import { storefrontApi } from '../../lib/storefrontApi'
import type { OwnerProduct, ProductInput } from '../../types/api'
import { NeedsPermission } from './NeedsPermission'
import { ProductForm } from './ProductForm'

const LIST = '/admin/products'

function ProductFormContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const { productId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const state = location.state as { fromList?: boolean; scoutPrefill?: ScoutPrefill } | null
  const [currency, setCurrency] = useState<string | null>(null)
  /** Undefined while loading; null when this store has no such product. */
  const [product, setProduct] = useState<OwnerProduct | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<'no' | 'ask' | 'busy'>('no')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!storeId) return
    storefrontApi.getStore(storeId).then((s) => setCurrency(s.currency)).catch(() => setCurrency('USD'))
  }, [storeId])

  // Asked for by its address in this store, which never answers with another store's product.
  useEffect(() => {
    setProduct(undefined)
    if (!productId || !storeId) return
    let current = true
    ownerCatalogApi
      .get(storeId, productId)
      .then((p) => current && setProduct(p))
      .catch(() => current && setProduct(null))
    return () => {
      current = false
    }
  }, [productId, storeId])

  if (!activeStore || !storeId) return <p className="text-text-secondary">No store found for this account yet.</p>

  /**
   * Back to the list: one step back in the history when the list opened the form, so the back button
   * never returns to a closed form; otherwise (a refresh, a new tab, a link) straight to the list.
   */
  function close() {
    if (state?.fromList) navigate(-1)
    else navigate(LIST, { replace: true })
  }

  async function save(input: ProductInput) {
    if (!storeId) return
    if (product) await productsApi.update(storeId, product.id, input)
    else await productsApi.create(storeId, input)
    close()
    toast.success(product ? `Saved "${input.title}".` : `Added "${input.title}" to your products.`)
  }

  async function remove() {
    if (!storeId || !product) return
    setDeleting('busy')
    try {
      await productsApi.remove(storeId, product.id)
      close()
      toast.success(`Deleted "${product.title}".`)
    } catch (e) {
      setDeleting('no')
      setError(errorMessage(e, `Could not delete "${product.title}".`))
    }
  }

  if (productId && product === null) {
    return (
      <div className="flex flex-col gap-2">
        <PageHeader title="Product not found" />
        <p className="text-text-secondary">This store has no product at this address. It may have been deleted.</p>
      </div>
    )
  }
  if (!currency || (productId && !product)) return <div className="flex justify-center py-16"><Spinner label="Loading product" /></div>

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={product ? `Edit ${product.title}` : 'Add product'}>
        {product?.status === 'active' && <Link to={`/store/${activeStore.slug}/products/${product.id}`} className={buttonStyles({ variant: 'secondary' })}>View in shop</Link>}
        {product && <Button variant="danger" onClick={() => setDeleting('ask')}>Delete product</Button>}
      </PageHeader>
      {error && <Alert>{error}</Alert>}
      <ProductForm
        key={product ? product.id : `new-${state?.scoutPrefill?.id ?? ''}`}
        storeId={storeId}
        currency={currency}
        initial={product ?? undefined}
        prefill={product ? undefined : state?.scoutPrefill}
        onSubmit={save}
        onCancel={close}
      />
      {product && (
        <Dialog open={deleting !== 'no'} onClose={() => setDeleting('no')} title={`Delete "${product.title}"?`}>
          <div className="flex flex-col gap-5">
            <p className="text-text-secondary">Past orders keep it, but this cannot be undone. To take it off sale for now, archive it instead.</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleting('no')} disabled={deleting === 'busy'}>Keep product</Button>
              <Button variant="danger" onClick={() => void remove()} loading={deleting === 'busy'}>Delete</Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  )
}

/** Adds a product (/admin/products/new) or edits one (/admin/products/<id>/edit). */
export function ProductFormPage() {
  return (
    <NeedsPermission permission="products_write" title="Product" what="Changing products needs the Products permission">
      <ProductFormContent />
    </NeedsPermission>
  )
}
