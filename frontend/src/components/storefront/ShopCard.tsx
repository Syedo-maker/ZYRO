import { Link } from 'react-router-dom'
import { useTheme } from '../../context/themeContext'
import { brandStyle } from '../../lib/brandTheme'
import type { DirectoryStore } from '../../types/directory'
import { Badge } from '../ui/Badge'
import { smallPhoto } from './ProductPhoto'

/** A shop in a list of shops: what it sells, in pictures, then its name. The whole card opens the shop. */
export function ShopCard({ shop }: { shop: DirectoryStore }) {
  const { theme } = useTheme()
  const [first, ...rest] = shop.photos ?? []
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-3xl border border-border bg-surface has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
      <div aria-hidden="true" className={`grid aspect-[8/5] gap-0.5 overflow-hidden ${rest.length ? 'grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : ''}`}>
        {first ? (
          <>
            <img src={smallPhoto(first)} alt="" loading="lazy" className="h-full w-full object-cover" />
            {rest.length > 0 && (
              <div className={`grid min-h-0 gap-0.5 ${rest.length > 1 ? 'grid-rows-2' : ''}`}>
                {rest.map((src) => <img key={src} src={smallPhoto(src)} alt="" loading="lazy" className="h-full min-h-0 w-full object-cover" />)}
              </div>
            )}
          </>
        ) : (
          <span className="grid place-items-center bg-brand font-serif text-8xl leading-none text-on-brand" style={brandStyle(shop.themeColor, theme)}>
            {shop.name.slice(0, 1).toUpperCase()}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          {shop.logoUrl && <img src={shop.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />}
          <h2 className="min-w-0 flex-1 break-words font-serif text-3xl leading-none tracking-tight">
            <Link to={`/store/${shop.slug}`} className="outline-none after:absolute after:inset-0 group-hover:text-brand-ink">{shop.name}</Link>
          </h2>
          {shop.demo ? <Badge tone="neutral">Demo shop</Badge> : shop.newStore ? <Badge tone="success">New shop</Badge> : null}
        </div>
        {shop.description && <p className="line-clamp-2 text-sm text-text-secondary">{shop.description}</p>}
        <p className="mt-auto pt-1 text-sm text-text-secondary">
          {shop.productCount} {shop.productCount === 1 ? 'product' : 'products'}{shop.category && `, mostly ${shop.category}`}
        </p>
      </div>
    </li>
  )
}
