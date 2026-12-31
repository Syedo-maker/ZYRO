import { useEffect, useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Spinner } from '../../components/ui/Spinner'
import { directoryApi } from '../../lib/directoryApi'
import { NotFoundPage } from '../ErrorPages'

/**
 * A store's short link, /s/your-shop: looks the address up once, then opens the store's own page. The
 * store page itself is unchanged (it is addressed by id); an unknown address is the normal 404 page.
 */
export function ShortStoreLinkPage() {
  const { slug = '' } = useParams()
  const [result, setResult] = useState<{ slug: string; id: string | null } | null>(null)

  useEffect(() => {
    let cancelled = false
    directoryApi.bySlug(slug.toLowerCase()).then(
      (r) => !cancelled && setResult({ slug, id: r.id }),
      () => !cancelled && setResult({ slug, id: null }),
    )
    return () => {
      cancelled = true
    }
  }, [slug])

  if (!result || result.slug !== slug) return <Spinner label="Opening the store" />
  return result.id ? <Navigate to={`/store/${result.slug}`} replace /> : <NotFoundPage />
}
