/** Uploaded photos are kept in two sizes (backend lib/photo.ts); an address from elsewhere has only itself. */
export const smallPhoto = (url: string) => url.replace(/(\/products\/[^/]+\/[0-9a-f-]{36})-l\.webp$/, '$1-s.webp')

/**
 * A product's photo filling its box, or its first letter when it has none. `small` is for lists and grids:
 * the small file is fetched, and only when it comes near the screen.
 */
export function ProductPhoto({ src, title, alt = '', small = false }: { src: string | null | undefined; title: string; alt?: string; small?: boolean }) {
  if (!src) {
    return (
      <span aria-hidden="true" className="flex h-full w-full items-center justify-center font-serif text-[min(8rem,60cqw)] leading-none text-text-muted opacity-40">
        {title.slice(0, 1).toUpperCase()}
      </span>
    )
  }
  return <img src={small ? smallPhoto(src) : src} alt={alt} loading={small ? 'lazy' : 'eager'} fetchPriority={small ? 'auto' : 'high'} decoding="async" className="h-full w-full object-cover" />
}
