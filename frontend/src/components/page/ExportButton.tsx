import { useState } from 'react'
import { rowActionStyles } from '../ui/Button'
import { useToast } from '../ui/useToast'
import { downloadFile } from '../../lib/download'
import { errorMessage } from '../../lib/ordersApi'

/** Downloads the figures beside it as a CSV file. `what` names them for a screen reader. */
export function ExportButton({ path, name, what }: { path: string; name: string; what: string }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    try {
      await downloadFile(path, name)
    } catch (e) {
      toast.error(errorMessage(e, 'Could not export this.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" disabled={busy} aria-label={`Export ${what}`} onClick={() => void save()} className={rowActionStyles()}>
      {busy ? 'Exporting…' : 'Export'}
    </button>
  )
}
