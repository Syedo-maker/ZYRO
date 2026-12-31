import { useState, type FormEvent } from 'react'
import { Panel } from '../../../components/page/PageHeader'
import { Button } from '../../../components/ui/Button'
import { FIELD } from '../../../components/ui/Input'
import { useToast } from '../../../components/ui/useToast'
import { formatDateTime } from '../../../lib/format'
import { emailText, eventText } from '../../../lib/orderHistory'
import { errorMessage, ordersApi } from '../../../lib/ordersApi'
import type { OrderDetail } from '../../../types/commerce'

const SHOWN = 8

/** Everything that happened to the order, newest first, with the emails it sent and the staff's notes. */
export function HistoryPanel({ order, storeId, money, onChanged }: { order: OrderDetail; storeId: string; money: (n: number) => string; onChanged: (order: OrderDetail) => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [all, setAll] = useState(false)
  const toast = useToast()

  const rows = [
    ...order.events.map((e) => ({ id: e.id, at: e.createdAt, by: e.by, failed: false, ...eventText(e, money) })),
    ...order.emails.map((m) => ({ id: m.id, at: m.sentAt ?? m.createdAt, by: null, ...emailText(m) })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  async function add(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      onChanged(await ordersApi.addNote(storeId, order.id, note.trim()))
      setNote('')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="History">
      <form onSubmit={add} className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-start">
        <textarea aria-label="Note for your team" placeholder="Note for your team" rows={1} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={`min-h-11 min-w-0 flex-1 border-border-input py-2.5 ${FIELD}`} />
        <Button type="submit" variant="secondary" loading={busy} disabled={!note.trim()}>Add note</Button>
      </form>
      <ol className="flex flex-col gap-4 text-sm">
        {(all ? rows : rows.slice(0, SHOWN)).map((r) => (
          <li key={r.id} className="flex flex-col gap-0.5">
            <span className={`break-words font-medium ${r.failed ? 'text-danger' : ''}`}>{r.title}</span>
            {r.detail && <span className="whitespace-pre-line break-words">{r.detail}</span>}
            <span className="text-text-secondary">{formatDateTime(r.at)}{r.by ? ` by ${r.by}` : ''}</span>
          </li>
        ))}
      </ol>
      {!all && rows.length > SHOWN && <Button variant="secondary" size="sm" className="mt-4" onClick={() => setAll(true)}>Show {rows.length - SHOWN} more</Button>}
    </Panel>
  )
}
