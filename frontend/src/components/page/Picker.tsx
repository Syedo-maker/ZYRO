import { useEffect, useId, useState, type ReactNode } from 'react'
import { FIELD } from '../ui/Input'

/**
 * A search box that lists what it finds underneath, for choosing one thing at a time (a product, a
 * customer). The arrow keys move through the list, Enter chooses, Escape closes it.
 */
export function Picker<T extends { id: string }>({ label, placeholder, search, row, onPick, nothing }: {
  label: string
  placeholder?: string
  search: (q: string) => Promise<T[]>
  row: (item: T) => ReactNode
  onPick: (item: T) => void
  /** Shown when nothing matches. */
  nothing: string
}) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<T[] | null>(null)
  const [at, setAt] = useState(0)
  const [failed, setFailed] = useState(false)
  const id = useId()
  const open = q.trim() !== '' && (found !== null || failed)

  useEffect(() => {
    const text = q.trim()
    if (!text) return setFound(null)
    let current = true
    const t = setTimeout(() => {
      search(text)
        .then((r) => {
          if (!current) return
          setFound(r)
          setAt(0)
          setFailed(false)
        })
        .catch(() => current && setFailed(true))
    }, 250)
    return () => {
      current = false
      clearTimeout(t)
    }
    // `search` is written inline by the caller; only the words start a new search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  function pick(item: T) {
    onPick(item)
    setQ('')
    setFound(null)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-box`} className="text-sm font-medium">{label}</label>
      <div className="relative">
        <input
          id={`${id}-box`}
          type="search"
          role="combobox"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open && found?.[at] ? `${id}-${at}` : undefined}
          placeholder={placeholder}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && q) {
              e.preventDefault()
              setQ('')
            }
            if (e.key === 'Enter') e.preventDefault()
            if (!open || !found?.length) return
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt((at + 1) % found.length) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt((at + found.length - 1) % found.length) }
            if (e.key === 'Enter') pick(found[at])
          }}
          className={`h-11 w-full border-border-input ${FIELD}`}
        />
        {open && (
          <ul id={`${id}-list`} role="listbox" aria-label={label} className="absolute inset-x-0 top-12 z-[var(--z-dropdown)] max-h-72 overflow-y-auto rounded-control border border-border bg-surface-2 text-sm shadow-lg">
            {failed ? (
              <li role="alert" className="px-3.5 py-3 text-danger">Could not search. Try again.</li>
            ) : found!.length === 0 ? (
              <li className="px-3.5 py-3 text-text-secondary">{nothing}</li>
            ) : (
              found!.map((item, i) => (
                <li
                  key={item.id}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={i === at}
                  onMouseEnter={() => setAt(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(item)}
                  className={`flex min-h-12 cursor-pointer items-center gap-3 px-3.5 py-2 ${i === at ? 'bg-subtle' : ''}`}
                >
                  {row(item)}
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </div>
  )
}
