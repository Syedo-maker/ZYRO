import { useState, type FormEvent } from 'react'
import { usePos } from '../../context/PosContext'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { errorMessage } from '../../lib/ordersApi'

/** What belongs to this device and not to the shop: where it stands and how it prints. */
export function DeviceDialog({ onClose }: { onClose: () => void }) {
  const { session, device, locationId, setDevice, online } = usePos()
  const [draft, setDraft] = useState({ ...device, locationId })
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    try {
      await setDevice(draft)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Dialog open title="This register" onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-5">
        {session.locations.length > 1 && (
          <LocationSelect value={draft.locationId} disabled={!online} onChange={(id) => setDraft({ ...draft, locationId: id })} />
        )}
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Receipt paper
          <select value={draft.paper} onChange={(e) => setDraft({ ...draft, paper: Number(e.target.value) as 80 | 58 })} className="h-11 rounded-control border border-border-input bg-surface px-3 text-sm">
            <option value={80}>80 mm</option>
            <option value={58}>58 mm</option>
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input type="checkbox" checked={draft.printAlways} onChange={(e) => setDraft({ ...draft, printAlways: e.target.checked })} className="h-5 w-5 accent-[var(--color-brand)]" />
          Print a receipt after every sale
        </label>
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" className="flex-1">Save</Button>
        </div>
      </form>
    </Dialog>
  )
}

export function LocationSelect({ value, onChange, disabled }: { value: string; onChange: (id: string) => void; disabled?: boolean }) {
  const { session } = usePos()
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      Location
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="h-11 rounded-control border border-border-input bg-surface px-3 text-sm disabled:opacity-60">
        {session.locations.map((l) => (
          <option key={l.id} value={l.id}>{l.name}</option>
        ))}
      </select>
    </label>
  )
}
