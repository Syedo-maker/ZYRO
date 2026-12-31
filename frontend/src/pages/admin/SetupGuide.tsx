import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Circle, CircleCheck } from 'lucide-react'
import { Panel } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/ui/useToast'
import { errorMessage } from '../../lib/ordersApi'
import { setupApi, type StoreSetup } from '../../lib/setupApi'

const STEPS: Record<StoreSetup['steps'][number]['id'], { text: string; note?: string; to: string }> = {
  product: { text: 'Add a product', to: '/admin/products/new' },
  payment: { text: 'Choose how customers pay', to: '/admin/settings#ways-to-pay' },
  delivery: { text: 'Set a delivery price', note: 'Delivery is free until you do.', to: '/admin/shipping' },
  email: { text: 'Confirm your email', note: 'Open the link we sent you.', to: '/admin/account' },
}

/** What is left before a closed shop can open, and the button that opens it. On Home until it does. */
export function SetupGuide({ storeId, setup, onChange }: { storeId: string; setup: StoreSetup; onChange: (s: StoreSetup) => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function open() {
    setBusy(true)
    setError(null)
    try {
      onChange(await setupApi.setOpen(storeId, true))
      toast.success('Your shop is open')
    } catch (e) {
      setError(errorMessage(e, 'Could not open your shop.'))
      setBusy(false)
    }
  }

  const ready = setup.steps.every((s) => s.done)
  return (
    <Panel brand title={ready ? 'Your shop is closed' : 'Set up your shop'} className="sm:p-8">
      {ready ? (
        <p>Customers cannot see it or order.</p>
      ) : (
        <ul role="list" className="border-t border-border">
          {setup.steps.map((s) => {
            const { text, note, to } = STEPS[s.id]
            const Mark = s.done ? CircleCheck : Circle
            return (
              <li key={s.id} className="border-b border-border">
                <Link to={to} className="flex min-h-14 items-center gap-3 py-2 -outline-offset-2 hover:underline hover:underline-offset-4">
                  <Mark aria-hidden="true" className="h-5 w-5 shrink-0" strokeWidth={1.75} />
                  <span className="min-w-0 flex-1">
                    <span className={s.done ? '' : 'font-bold'}>{text}</span>
                    {s.done ? <span className="sr-only"> (done)</span> : note && <span className="block text-sm">{note}</span>}
                  </span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      <Button type="button" className="mt-6" loading={busy} disabled={!setup.canOpen} onClick={() => void open()}>Open shop</Button>
    </Panel>
  )
}
