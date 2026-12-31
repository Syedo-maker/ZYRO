import { formatDate, formatMoney } from './format'
import type { DiscountCode } from '../types/shop'

type Offer = Pick<DiscountCode, 'type' | 'value' | 'buyQuantity' | 'getQuantity' | 'minSubtotal' | 'oncePerCustomer'>

/** "10% off", "Buy 2, get 1 free, from Rs 1,500". */
export function offerText(d: Offer, currency: string): string {
  const what =
    d.type === 'free_shipping' ? 'Free delivery'
    : d.type === 'buy_x_get_y' ? `Buy ${d.buyQuantity}, get ${d.getQuantity} free`
    : d.type === 'percentage' ? `${d.value}% off`
    : `${formatMoney(d.value, currency)} off`
  return [what, d.minSubtotal && `from ${formatMoney(d.minSubtotal, currency)}`, d.oncePerCustomer && 'once per customer'].filter(Boolean).join(', ')
}

/** When it runs: "From 1 Jan", "Until 31 Jan", "1 Jan to 31 Jan", or nothing for always. */
export function runsText(d: Pick<DiscountCode, 'startsAt' | 'expiresAt'>): string {
  if (d.startsAt && d.expiresAt) return `${formatDate(d.startsAt)} to ${formatDate(d.expiresAt)}`
  if (d.startsAt) return `From ${formatDate(d.startsAt)}`
  return d.expiresAt ? `Until ${formatDate(d.expiresAt)}` : ''
}

/** yyyy-mm-dd for a date input, from an ISO instant, in the merchant's own zone. */
export const toDateInput = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-CA') : '')
/** The chosen days as instants, so the first and the last day are both whole. */
export const startOfDay = (date: string) => new Date(`${date}T00:00:00`).toISOString()
export const endOfDay = (date: string) => new Date(`${date}T23:59:59`).toISOString()
