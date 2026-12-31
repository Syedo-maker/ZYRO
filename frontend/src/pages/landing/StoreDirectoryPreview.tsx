import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { ShopCard } from '../../components/storefront/ShopCard'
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

        <ul role="list" className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {stores.slice(0, 6).map((shop) => <ShopCard key={shop.id} shop={shop} />)}
        </ul>

          <div className="mt-9">
            <Link
              to="/shop"
              className={buttonStyles({ variant: 'secondary' })}
            >
              Browse shops
            </Link>
          </div>
      </div>
    </section>
  )
}
