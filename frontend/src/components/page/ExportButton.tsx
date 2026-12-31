import { useState } from 'react'
import { rowActionStyles } from '../ui/Button'
import { useToast } from '../ui/useToast'
import { downloadFile } from '../../lib/download'
import { errorMessage } from '../../lib/ordersApi'

/** Downloads what is beside it: figures as a CSV file, or someone's data as JSON. `what` names it for a screen reader. */
export function ExportButton({ path, name, what, type = 'csv' }: { path: string; name: string; what: string; type?: 'csv' | 'json' }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    try {
      await downloadFile(path, name, type)
    } catch (e) {
      toast.error(errorMessage(e, 'Could not download this.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" disabled={busy} aria-label={`${type === 'csv' ? 'Export' : 'Download'} ${what}`} onClick={() => void save()} className={rowActionStyles()}>
      {type === 'csv' ? (busy ? 'Exporting…' : 'Export') : busy ? 'Downloading…' : 'Download'}
    </button>
  )
}
