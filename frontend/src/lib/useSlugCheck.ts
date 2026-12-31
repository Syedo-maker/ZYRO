import { useEffect, useRef, useState } from 'react'
import { directoryApi } from './directoryApi'
import { isValidSlug } from './storeSlug'

/** What is known about the address typed so far. */
export type SlugCheck = 'idle' | 'short' | 'checking' | 'available' | 'taken' | 'invalid'

/**
 * Whether a shop address is free, looked up a moment after typing stops. The server checks again when it is saved, so
 * this is only a hint; an answer for an address that was changed since is ignored. `mine` are this shop's own ones.
 */
export function useSlugCheck(slug: string, onRefused?: () => void, mine: string[] = []): SlugCheck {
  const [checked, setChecked] = useState<{ slug: string; state: SlugCheck }>({ slug: '', state: 'idle' })
  const refused = useRef(onRefused)
  useEffect(() => {
    refused.current = onRefused
  })
  const known = mine.includes(slug)
  useEffect(() => {
    if (!isValidSlug(slug) || known) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      directoryApi.slugAvailability(slug).then(
        (r) => {
          if (cancelled) return
          setChecked({ slug, state: r.available ? 'available' : r.reason === 'taken' ? 'taken' : 'invalid' })
          if (!r.available) refused.current?.()
        },
        () => !cancelled && setChecked({ slug, state: 'idle' }),
      )
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [slug, known])
  if (!slug || known) return 'idle'
  if (!isValidSlug(slug)) return slug.length < 3 ? 'short' : 'invalid'
  return checked.slug === slug ? checked.state : 'checking'
}
