import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * A list page's filters, kept in the address, so a refresh, a bookmark and the back button all keep
 * them. Changing any filter goes back to page 1. Typing in the search box updates the address once the
 * typing pauses, replacing the entry rather than adding one per letter.
 */
export function useListSearch() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const page = Math.max(1, Math.floor(Number(params.get('page')) || 1))
  const [typed, setTyped] = useState(q)
  const sent = useRef(q)

  // The address changed from outside the box (the back button, a tab): show what it says.
  useEffect(() => {
    if (q === sent.current) return
    sent.current = q
    setTyped(q)
  }, [q])

  const next = useCallback(
    (changes: Record<string, string>) => {
      const p = new URLSearchParams(params)
      if (!('page' in changes)) p.delete('page')
      for (const [k, v] of Object.entries(changes)) {
        if (v) p.set(k, v)
        else p.delete(k)
      }
      return p
    },
    [params],
  )

  useEffect(() => {
    const value = typed.trim()
    if (value === sent.current) return
    const t = setTimeout(() => {
      sent.current = value
      setParams(next({ q: value }), { replace: true })
    }, 300)
    return () => clearTimeout(t)
  }, [typed, next, setParams])

  /** The address of this list with some filters changed; an empty value removes one. */
  const hrefFor = (changes: Record<string, string>) => {
    const s = next(changes).toString()
    return s ? `?${s}` : '.'
  }

  return { params, q, page, typed, setTyped, set: (changes: Record<string, string>) => setParams(next(changes)), hrefFor }
}
