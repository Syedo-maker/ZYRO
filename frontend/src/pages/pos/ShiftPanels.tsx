import { useState, type FormEvent } from 'react'
import { usePos } from '../../context/PosContext'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Input } from '../../components/ui/Input'
import { errorMessage } from '../../lib/ordersApi'
import { formatDateTime, formatMoney } from '../../lib/format'
import { posApi } from '../../lib/posApi'
import type { PosShift } from '../../types/pos'
import { LocationSelect } from './DeviceDialog'
import { PrintCopy } from './Receipt'

/** Shown instead of the register until someone counts the drawer and opens a shift. */
export function OpenShiftCard() {
  const { storeId, session, setShift, locationId, device, setDevice, online } = usePos()
  const [float, setFloat] = useState('0')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      setShift(await posApi.openShift(storeId, { openingFloat: Number(float), locationId }))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center justify-center px-4 py-16">
      <form onSubmit={submit} className="brand-block flex w-full max-w-lg flex-col gap-5 rounded-3xl p-8 sm:p-10">
        <h1 className="title">Open the register</h1>
        <p className="text-sm text-text-secondary">
          Count the cash in the drawer and enter it as the starting float. Sales can be rung up once a shift is open.
        </p>
        {session.locations.length > 1 && (
          <LocationSelect value={locationId} onChange={(id) => void setDevice({ ...device, locationId: id }).catch((err: unknown) => setError(errorMessage(err)))} />
        )}
        <Input
          id="float"
          label={`Starting cash (${session.store.currency})`}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          required
          value={float}
          onChange={(e) => setFloat(e.target.value)}
        />
        {error && <Alert>{error}</Alert>}
        <Button type="submit" disabled={busy || !online} className="h-12">
          {busy ? 'Opening...' : 'Open shift'}
        </Button>
      </form>
    </div>
  )
}

/**
 * Closing counts the drawer without showing what it should hold (a blind count), then
 * reveals the expected cash and the difference.
 */
export function CloseShiftDialog({ onClose }: { onClose: () => void }) {
  const { storeId, session, shift, setShift, locationId } = usePos()
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<PosShift | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const closed = await posApi.closeShift(storeId, { countedCash: Number(counted), note: note.trim() || undefined, locationId })
      setResult(closed)
      setShift(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open title={result ? 'Shift closed' : 'Close shift'} onClose={onClose} size="lg">
      {result ? (
        <ShiftReport shift={result} currency={session.store.currency} onDone={onClose} />
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">
            {shift && `Open since ${formatDateTime(shift.openedAt)}. `}Count all the cash in the drawer. The expected amount is shown after you close.
          </p>
          <Input
            id="counted"
            label={`Cash counted (${session.store.currency})`}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            required
            autoFocus
            value={counted}
            onChange={(e) => setCounted(e.target.value)}
          />
          <Input id="close-note" label="Note (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <Alert>{error}</Alert>}
          <div className="flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={busy || counted === ''}>
              {busy ? 'Closing...' : 'Close shift'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

export function VarianceLine({ variance, money }: { variance: number; money: (n: number) => string }) {
  if (variance === 0) return <Alert tone="success">The drawer balances exactly.</Alert>
  return variance < 0 ? (
    <Alert>The drawer is short by {money(Math.abs(variance))}.</Alert>
  ) : (
    <Alert tone="info">The drawer is over by {money(variance)}.</Alert>
  )
}

/** Everything one shift took and paid back, and whether the drawer agreed. Also what the printer gets. */
export function ShiftReport({ shift, currency, onDone }: { shift: PosShift; currency: string; onDone: () => void }) {
  const { storeId, session } = usePos()
  const money = (n: number) => formatMoney(n, currency)
  const t = shift.totals
  const where = session.locations.length > 1 ? session.locations.find((l) => l.id === shift.locationId)?.name : null
  const lines: [string, string][] = [
    ['Opened', `${formatDateTime(shift.openedAt)}${shift.openedBy.name ? `, ${shift.openedBy.name}` : ''}`],
    ...(shift.closedAt ? [['Closed', `${formatDateTime(shift.closedAt)}${shift.closedBy?.name ? `, ${shift.closedBy.name}` : ''}`] as [string, string]] : []),
    ...(where ? [['Location', where] as [string, string]] : []),
    ['Sales in this shift', `${t.salesCount} (${money(t.grossSales)})`],
    ['Cash sales', money(t.cashSales)],
    ...(t.cardSales ? [['Card sales', money(t.cardSales)] as [string, string]] : []),
    ...(t.otherSales ? [['Other sales', money(t.otherSales)] as [string, string]] : []),
    ['Paid back', money(t.refundsTotal)],
    ['Starting cash', money(shift.openingFloat)],
    ['Cash paid back', money(t.cashRefunds)],
    ['Expected in drawer', money(shift.expectedCash)],
    ...(shift.countedCash === null ? [] : [['Counted', money(shift.countedCash)] as [string, string]]),
    ...(shift.variance ? [['Difference', money(shift.variance)] as [string, string]] : []),
    ...(shift.note ? [['Note', shift.note] as [string, string]] : []),
  ]
  const table = (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {lines.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-text-secondary">{label}</dt>
          <dd className="text-right font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
  return (
    <div className="flex flex-col gap-4">
      {table}
      {shift.variance !== null && <VarianceLine variance={shift.variance} money={money} />}
      <div className="flex gap-3">
        <Button variant="secondary" className="h-12" onClick={() => window.print()}>Print</Button>
        <Button onClick={onDone} className="h-12 flex-1">Done</Button>
      </div>
      <PrintCopy storeId={storeId}>
        <p className="pb-3 text-center text-base font-bold">{session.store.name}, shift report</p>
        {table}
      </PrintCopy>
    </div>
  )
}
