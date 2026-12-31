import { useId, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { Button } from '../ui/Button'
import { FIELD } from '../ui/Input'
import { Panel } from './PageHeader'

/** The shop's own labels on an order or a customer. Each change is saved at once. */
export function TagsPanel({ tags, suggestions, onSave }: { tags: string[]; suggestions: string[]; onSave: (tags: string[]) => Promise<void> }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const id = useId()

  async function save(next: string[]) {
    setBusy(true)
    try {
      await onSave(next)
      setTyped('')
    } finally {
      setBusy(false)
    }
  }
  function add(e: FormEvent) {
    e.preventDefault()
    const tag = typed.trim()
    if (tag && !tags.some((t) => t.toLowerCase() === tag.toLowerCase())) void save([...tags, tag])
    else setTyped('')
  }

  return (
    <Panel title="Tags">
      {tags.length > 0 && (
        <ul role="list" className="mb-3 flex flex-wrap gap-2">
          {tags.map((t) => (
            <li key={t} className="flex min-w-0 items-center rounded-md bg-subtle pl-2.5 text-sm">
              <span className="min-w-0 break-words">{t}</span>
              <button type="button" disabled={busy} aria-label={`Remove tag ${t}`} onClick={() => void save(tags.filter((x) => x !== t))} className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-text-secondary hover:text-text">
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex gap-2">
        <input aria-label="New tag" list={id} value={typed} maxLength={40} onChange={(e) => setTyped(e.target.value)} className={`h-11 min-w-0 flex-1 border-border-input ${FIELD}`} />
        <datalist id={id}>
          {suggestions.filter((s) => !tags.includes(s)).map((s) => <option key={s} value={s} />)}
        </datalist>
        <Button type="submit" variant="secondary" disabled={busy || !typed.trim()}>Add tag</Button>
      </form>
    </Panel>
  )
}
