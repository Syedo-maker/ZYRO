import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { PageText } from '../../components/storefront/PageText'
import { Alert } from '../../components/ui/Alert'
import { Spinner } from '../../components/ui/Spinner'
import { useStore } from '../../context/StoreContext'
import { ApiError } from '../../lib/apiClient'
import { errorMessage } from '../../lib/ordersApi'
import { clampDescription, usePageMeta } from '../../lib/pageMeta'
import { siteApi } from '../../lib/siteApi'
import { NotFoundPage } from '../ErrorPages'

/** A page the shop wrote itself: about, size guide, questions. */
export function ShopPage() {
  const store = useStore()
  const { slug = '' } = useParams()
  const [page, setPage] = useState<{ slug: string; title: string; body: string } | null>(null)
  const [error, setError] = useState<unknown>(null)
  usePageMeta(page && { title: `${page.title} | ${store.name}`, description: clampDescription(page.body.replace(/^(#+|-)\s+/gm, '')) })

  useEffect(() => {
    let current = true
    setPage(null)
    setError(null)
    siteApi.read(store.id, slug).then((p) => current && setPage(p)).catch((e) => current && setError(e))
    return () => {
      current = false
    }
  }, [store.id, slug])

  if (error instanceof ApiError && error.status === 404) return <NotFoundPage />
  if (error) return <Alert>{errorMessage(error)}</Alert>
  if (!page) return <Spinner label="Loading the page" />
  return (
    <article className="flex max-w-3xl flex-col gap-8">
      <h1 className="title">{page.title}</h1>
      <PageText body={page.body} />
    </article>
  )
}
