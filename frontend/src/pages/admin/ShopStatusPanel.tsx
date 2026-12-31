import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Panel } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { errorMessage } from '../../lib/ordersApi'
import { setupApi, useStoreSetup } from '../../lib/setupApi'

/** Opens and closes the shop. While something is still missing, Home has the steps. */
export function ShopStatusPanel({ storeId }: { storeId: string }) {
  const { setup, setSetup, error: loadError } = useStoreSetup(storeId, true)
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function change(open: boolean) {
    setBusy(true)
    setError(null)
    try {
      setSetup(await setupApi.setOpen(storeId, open))
      toast.success(open ? 'Your shop is open' : 'Your shop is closed')
    } catch (e) {
      setError(errorMessage(e, 'Could not change this.'))
    } finally {
      setBusy(false)
      setAsking(false)
    }
  }

  return (
    <Panel title="Online shop">
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {!setup ? (
        loadError ? <Alert>{errorMessage(loadError)}</Alert> : <Spinner label="Loading" />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p>{setup.open ? 'Open. Customers can see it and order.' : 'Closed. Customers cannot see it or order.'}</p>
          {setup.open ? (
            <Button type="button" variant="secondary" onClick={() => setAsking(true)}>Close shop</Button>
          ) : setup.canOpen ? (
            <Button type="button" loading={busy} onClick={() => void change(true)}>Open shop</Button>
          ) : (
            <Link to="/admin/dashboard" className="font-medium underline underline-offset-4">Finish setting up</Link>
          )}
        </div>
      )}
      <Dialog open={asking} title="Close your shop?" onClose={() => setAsking(false)}>
        <p className="text-text-secondary">Customers will see that it is closed and cannot order. Orders you already have, and the register, are not affected.</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={() => setAsking(false)}>Cancel</Button>
          <Button type="button" loading={busy} onClick={() => void change(false)}>Close shop</Button>
        </div>
      </Dialog>
    </Panel>
  )
}
