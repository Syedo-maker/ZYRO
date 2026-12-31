import type { PlacedOrder } from '../../lib/paymentsApi'

/** The account a shopper sends the money to. Each value is selected whole by one tap, ready to copy. */
export function PayToDetails({ payTo }: { payTo: NonNullable<PlacedOrder['payTo']> }) {
  return (
    <>
      <dl className="mb-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
        {([['Bank', payTo.bankName], ['Account name', payTo.accountName], ['Account number', payTo.accountNumber]] as const).map(([label, v]) => v && (
          <div key={label} className="contents"><dt className="text-text-secondary">{label}</dt><dd className="select-all break-words font-medium">{v}</dd></div>
        ))}
      </dl>
      {payTo.instructions && <p className="mb-5 whitespace-pre-line break-words text-sm">{payTo.instructions}</p>}
    </>
  )
}
