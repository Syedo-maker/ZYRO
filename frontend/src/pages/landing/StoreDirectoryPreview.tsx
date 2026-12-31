import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { brandStyle } from '../../lib/brandTheme'
import { useTheme } from '../../context/themeContext'
import { directoryApi } from '../../lib/directoryApi'
import type { DirectoryStore } from '../../types/directory'

/**
 * A few real shops from the public directory.
 *
 * It shows only shops the directory itself would list, which already means their owner opted in and
 * they have a real catalogue. **The whole section removes itself** when there are fewer than three
 * such shops, rather than padding the page with invented ones: an empty row of placeholder shops
 * would be exactly the kind of fake social proof this page avoids.
 */
const MINIMUM_TO_SHOW = 3

export function StoreDirectoryPreview() {
  const { theme } = useTheme()
  const [stores, setStores] = useState<DirectoryStore[] | null>(null)

  useEffect(() => {
    directoryApi
      .list({ limit: 6 })
      // Real shops only: the showcase demo store is not proof that anyone sells on ZYRO.
      .then((r) => setStores(r.stores.filter((store) => !store.demo)))
      .catch(() => setStores([]))
  }, [])

  // Still loading, or genuinely too few real shops to show: render nothing at all.
  if (stores === null || stores.length < MINIMUM_TO_SHOW) return null

  return (
    <section className=" py-20 lg:py-32">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="rise font-serif text-h1 font-normal tracking-tight">
            Shops <em className="italic text-accent-ink">on ZYRO.</em>
          </h2>

        <ul role="list" className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stores.slice(0, 6).map((store) => (
            <li key={store.id}>
                <Link
                  to={`/store/${store.slug}`}
                  className="flex h-full flex-col gap-3 rounded-2xl border border-border bg-surface p-5 hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <div className="flex items-center gap-3">
                    {store.logoUrl ? (
                      <img src={store.logoUrl} alt="" loading="lazy" className="h-10 w-10 rounded-control object-cover" />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-10 w-10 items-center justify-center rounded-control bg-brand font-display text-sm font-bold text-on-brand"
                        style={brandStyle(store.themeColor, theme)}
                      >
                        {store.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-bold text-text">{store.name}</h3>
                      {store.category && <p className="truncate text-xs text-text-muted">{store.category}</p>}
                    </div>
                  </div>
                  {store.description && <p className="line-clamp-2 text-sm text-text-secondary">{store.description}</p>}
                  <p className="mt-auto text-xs text-text-muted">
                    {store.productCount} {store.productCount === 1 ? 'product' : 'products'}
                  </p>
                </Link>
            </li>
          ))}
        </ul>

          <div className="mt-9">
            <Link
              to="/shop"
              className={buttonStyles({ variant: 'secondary' })}
            >
              Browse stores
            </Link>
          </div>
      </div>
    </section>
  )
}
