import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { storeSearchApi } from '../../lib/customersApi'
import { formatMoney } from '../../lib/format'
import type { SearchResults } from '../../types/customers'
import { Dialog } from '../ui/Dialog'
import { FIELD } from '../ui/Input'

interface Hit {
  id: string
  to: string
  title: string
  detail: string
}

function groupsOf(r: SearchResults): { label: string; hits: Hit[] }[] {
  return [
    { label: 'Orders', hits: r.orders.map((o) => ({ id: `o${o.id}`, to: `/admin/orders/${o.id}`, title: `#${o.orderNumber}${o.customerName ? ` ${o.customerName}` : ''}`, detail: formatMoney(o.total, o.currency) })) },
    { label: 'Customers', hits: r.customers.map((c) => ({ id: `c${c.id}`, to: `/admin/customers/${c.id}`, title: c.name ?? c.phone ?? c.email ?? 'Customer', detail: (c.name && (c.phone ?? c.email)) || '' })) },
    { label: 'Products', hits: r.products.map((p) => ({ id: `p${p.id}`, to: `/admin/products/${p.id}/edit`, title: p.title, detail: p.sku ?? '' })) },
  ].filter((g) => g.hits.length > 0)
}

function SearchPanel({ storeId, onGo }: { storeId: string; onGo: (to: string) => void }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<SearchResults | null>(null)
  const [failed, setFailed] = useState(false)
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const groups = results ? groupsOf(results) : []
  const hits = groups.flatMap((g) => g.hits)

  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    const text = q.trim()
    if (!text) return setResults(null)
    let current = true
    const t = setTimeout(() => {
      storeSearchApi
        .search(storeId, text)
        .then((r) => {
          if (!current) return
          setResults(r)
          setAt(0)
          setFailed(false)
        })
        .catch(() => current && setFailed(true))
    }, 200)
    return () => {
      current = false
      clearTimeout(t)
    }
  }, [q, storeId])

  return (
    <div className="flex flex-col gap-4">
      <input
        ref={input}
        type="search"
        role="combobox"
        autoComplete="off"
        aria-label="Search orders, customers and products"
        aria-expanded={hits.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={hits[at] ? `${id}-${at}` : undefined}
        placeholder="Orders, customers and products"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (hits.length === 0) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt((at + 1) % hits.length) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt((at + hits.length - 1) % hits.length) }
          if (e.key === 'Enter') { e.preventDefault(); onGo(hits[at].to) }
        }}
        className={`h-12 w-full border-border-input ${FIELD}`}
      />
      <div id={`${id}-list`} role="listbox" aria-label="Results" className="-mx-2 flex min-h-72 flex-col gap-4 text-sm">
        {failed ? (
          <p role="alert" className="px-2 text-danger">Could not search. Try again.</p>
        ) : results && hits.length === 0 ? (
          <p className="px-2 text-text-secondary">Nothing matches.</p>
        ) : (
          groups.map((g) => (
            <div key={g.label} role="group" aria-label={g.label}>
              <p aria-hidden="true" className="px-2 pb-1 font-medium text-text-secondary">{g.label}</p>
              {g.hits.map((h) => {
                const n = hits.indexOf(h)
                return (
                  <div key={h.id} id={`${id}-${n}`} role="option" aria-selected={n === at} onMouseEnter={() => setAt(n)} onClick={() => onGo(h.to)} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-2 ${n === at ? 'bg-subtle' : ''}`}>
                    <span className="min-w-0 flex-1 truncate font-medium">{h.title}</span>
                    <span className="max-w-[45%] shrink-0 truncate text-text-secondary tabular-nums">{h.detail}</span>
                  </div>
                )
              })}
            </div>
          ))
        )}
      </div>
    </div>
  )
}

/** The search in the dashboard's top bar: orders, customers and products of this store. Ctrl K opens it. */
export function StoreSearch({ storeId }: { storeId: string }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey)) return
      // Not on top of another dialog.
      if (document.querySelector('dialog[open]')) return
      e.preventDefault()
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Search (Ctrl K)"
        className="flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-control text-sm text-on-inverse-secondary hover:bg-subtle hover:text-on-inverse sm:w-72 sm:justify-start sm:border sm:border-border-input sm:px-3"
      >
        <Search aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span className="max-sm:sr-only">Search your store</span>
      </button>
      {open && (
        <Dialog open onClose={() => setOpen(false)} title="Search your store" size="lg">
          <SearchPanel storeId={storeId} onGo={(to) => { setOpen(false); navigate(to) }} />
        </Dialog>
      )}
    </>
  )
}
