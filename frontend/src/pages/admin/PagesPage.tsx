import { ArrowDown, ArrowUp, ChevronRight, X } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Panel } from '../../components/page/PageHeader'
import { SaveBar } from '../../components/page/SaveBar'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { buttonStyles } from '../../components/ui/Button'
import { FIELD } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { categoriesApi } from '../../lib/categoriesApi'
import { errorMessage } from '../../lib/ordersApi'
import { collectionsApi } from '../../lib/productsApi'
import { siteApi, type MenuItem, type ShopPage } from '../../lib/siteApi'
import { OwnerOnly } from './OwnerOnly'

const MAX = 12
const keyOf = (i: Pick<MenuItem, 'type' | 'id'>) => `${i.type}:${i.id}`
const GROUPS = [['collection', 'Collections'], ['category', 'Categories'], ['page', 'Pages']] as const
const ICON = 'grid h-10 w-10 place-items-center rounded-full text-text-secondary hover:bg-subtle hover:text-text disabled:opacity-30'

/** The links under the shop's header, in the owner's order. With none, the shop shows its categories. */
function MenuForm({ storeId, choices, start }: { storeId: string; choices: MenuItem[]; start: MenuItem[] }) {
  const toast = useToast()
  const [saved, setSaved] = useState(start)
  const [items, setItems] = useState(start)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const left = choices.filter((c) => !items.some((i) => keyOf(i) === keyOf(c)))

  const move = (at: number, by: 1 | -1) => {
    const next = [...items]
    next.splice(at + by, 0, ...next.splice(at, 1))
    setItems(next)
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { items: now } = await siteApi.setMenu(storeId, items.map(({ type, id }) => ({ type, id })))
      setSaved(now)
      setItems(now)
      toast.success('Menu saved')
    } catch (err) {
      setError(errorMessage(err, 'Could not save the menu.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
      {items.length === 0 ? (
        <p className="text-sm text-text-secondary">Your shop shows its categories. Add links to choose your own.</p>
      ) : (
        <ol className="-mx-5 border-y border-border text-sm">
          {items.map((item, i) => (
            <li key={keyOf(item)} className="flex min-h-12 items-center gap-1 border-t border-border py-1 pl-5 pr-3 first:border-0">
              <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
              <button type="button" className={ICON} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${item.title} up`}><ArrowUp aria-hidden="true" className="h-4 w-4" /></button>
              <button type="button" className={ICON} disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${item.title} down`}><ArrowDown aria-hidden="true" className="h-4 w-4" /></button>
              <button type="button" className={ICON} onClick={() => setItems(items.filter((x) => x !== item))} aria-label={`Remove ${item.title}`}><X aria-hidden="true" className="h-4 w-4" /></button>
            </li>
          ))}
        </ol>
      )}
      {left.length > 0 && items.length < MAX && (
        <select
          aria-label="Add a link"
          value=""
          onChange={(e) => {
            const add = left.find((c) => keyOf(c) === e.target.value)
            if (add) setItems([...items, add])
          }}
          className={`h-11 w-full border-border-input sm:w-72 ${FIELD}`}
        >
          <option value="" disabled>Add a link</option>
          {GROUPS.map(([type, label]) => {
            const of = left.filter((c) => c.type === type)
            return of.length > 0 && <optgroup key={type} label={label}>{of.map((c) => <option key={c.id} value={keyOf(c)}>{c.title}</option>)}</optgroup>
          })}
        </select>
      )}
      <SaveBar changed={items.map(keyOf).join() !== saved.map(keyOf).join()} busy={busy} error={error} onDiscard={() => { setItems(saved); setError(null) }} />
    </form>
  )
}

function PagesContent({ storeId }: { storeId: string }) {
  const [data, setData] = useState<{ pages: ShopPage[]; menu: MenuItem[]; choices: MenuItem[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [{ data: pages }, { items: menu }, categories, collections] = await Promise.all([siteApi.pages(storeId), siteApi.menu(storeId), categoriesApi.list(storeId), collectionsApi.list(storeId)])
    setData({
      pages,
      menu,
      choices: [
        ...collections.filter((c) => c.visible).map((c) => ({ type: 'collection' as const, id: c.id, title: c.title })),
        ...categories.filter((c) => c.productCount > 0).map((c) => ({ type: 'category' as const, id: c.id, title: c.name })),
        ...pages.filter((p) => p.visible).map((p) => ({ type: 'page' as const, id: p.id, title: p.title })),
      ],
    })
  }, [storeId])
  useEffect(() => {
    load().catch((e) => setError(errorMessage(e, 'Could not load your pages.')))
  }, [load])

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner label="Loading your pages" />
  return (
    <>
      <Panel title="Pages" action={<Link to="/admin/pages/new" className={buttonStyles({ size: 'sm' })}>Write page</Link>}>
        {data.pages.length === 0 ? (
          <p className="text-sm text-text-secondary">Tell your story, or answer what customers keep asking.</p>
        ) : (
          <ul role="list" className="-mx-5 -mb-5 border-t border-border text-sm">
            {data.pages.map((p) => (
              <li key={p.id} className="border-t border-border first:border-0">
                <Link to={`/admin/pages/${p.id}`} className="flex min-h-14 items-center gap-3 px-5 -outline-offset-2 hover:bg-subtle">
                  <span className="min-w-0 flex-1 truncate font-medium">{p.title}</span>
                  {!p.visible && <Badge tone="neutral">Hidden</Badge>}
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Menu"><MenuForm storeId={storeId} choices={data.choices} start={data.menu} /></Panel>
    </>
  )
}

/** The words of the shop: its own pages, and the links under its header. */
export function PagesPage() {
  return <OwnerOnly title="Pages and menu">{(shop) => <PagesContent key={shop.id} storeId={shop.id} />}</OwnerOnly>
}
