import { Dialog } from '../../components/ui/Dialog'
import type { PosProduct } from '../../types/pos'

type Variant = PosProduct['variants'][number]

/** Which size or colour the customer is buying. One tap adds it. */
export function VariantDialog({ product, money, onChoose, onClose }: { product: PosProduct; money: (n: number) => string; onChoose: (v: Variant) => void; onClose: () => void }) {
  return (
    <Dialog open title={product.title} onClose={onClose} size="lg">
      <ul role="list" className="grid gap-2 sm:grid-cols-2">
        {product.variants.map((v) => (
          <li key={v.id}>
            <button
              type="button"
              disabled={v.stock < 1}
              onClick={() => onChoose(v)}
              className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border border-border-input px-4 py-2.5 text-left hover:bg-subtle disabled:opacity-60"
            >
              <span className="min-w-0">
                <span className="block break-words font-semibold">{v.title}</span>
                <span className={`text-sm ${v.stock < 1 ? 'text-danger' : 'text-text-secondary'}`}>{v.stock < 1 ? 'Out of stock' : `${v.stock} in stock`}</span>
              </span>
              <span className="shrink-0 tabular-nums">{money(v.price)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
