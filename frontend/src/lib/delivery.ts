import type { DeliveryOption, ShippingZone } from '../types/commerce'

type Days = Pick<DeliveryOption, 'minDays' | 'maxDays'>

/** "2 to 4 days", "1 day", "Same day". Null when the shop has not said. */
export function deliveryDays({ minDays, maxDays }: Days): string | null {
  const [from, to] = [minDays ?? maxDays, maxDays ?? minDays]
  if (from === null || to === null) return null
  if (to === 0) return 'Same day'
  if (from === to) return `${to} ${to === 1 ? 'day' : 'days'}`
  return `${from === 0 ? 'Same day' : from} to ${to} ${to === 1 ? 'day' : 'days'}`
}

/** What delivery costs before the shopper has given a city: "Delivery from Rs 150, 1 to 5 days. Free from Rs 3,000." */
export function deliverySummary(areas: ShippingZone[], money: (n: number) => string): string {
  if (areas.length === 0) return 'Free delivery.'
  const rates = areas.map((a) => a.rateAmount)
  const [low, high] = [Math.min(...rates), Math.max(...rates)]
  const cost = high === 0 ? 'Free delivery' : low === high ? `Delivery ${money(low)}` : low === 0 ? `Delivery up to ${money(high)}` : `Delivery from ${money(low)}`
  const said = areas.filter((a) => a.minDays !== null || a.maxDays !== null)
  // Only when every area says how long it takes: a promise for one city is not one for all.
  const days = said.length === areas.length
    ? deliveryDays({ minDays: Math.min(...said.map((a) => (a.minDays ?? a.maxDays)!)), maxDays: Math.max(...said.map((a) => (a.maxDays ?? a.minDays)!)) })
    : null
  const free = high > 0 && areas.every((a) => a.freeAbove !== null && a.freeAbove === areas[0].freeAbove) ? areas[0].freeAbove : null
  return `${cost}${days ? `, ${days.toLowerCase()}` : ''}.${free ? ` Free from ${money(free)}.` : ''}`
}

/** What a shopper gives at checkout, whichever way they pay. */
export interface DeliveryDetails {
  name: string
  phone: string
  email: string
  line1: string
  line2: string
  city: string
  state: string
  postalCode: string
  country: string
}
export type DeliveryField = keyof DeliveryDetails

/** Pakistani numbers are checked for length, others only for looking like a number. */
export function phoneProblem(phone: string, country: string): string | null {
  const digits = phone.replace(/\D/g, '')
  if (!digits) return 'Enter a phone number'
  if (/[^\d\s()+.-]/.test(phone)) return 'Use digits only'
  if (country === 'PK' && !/^\+(?!92)|^00(?!92)/.test(phone.trim())) {
    const local = digits.replace(/^(00)?92/, '').replace(/^0/, '')
    if (!/^3\d{9}$/.test(local) && !/^[1-9]\d{8,9}$/.test(local)) return 'Enter a number like 0300 1234567'
    if (/^3/.test(local) && local.length !== 10) return 'Enter a number like 0300 1234567'
    return null
  }
  return digits.length >= 7 && digits.length <= 15 ? null : 'Enter a full phone number'
}

export function deliveryProblems(d: DeliveryDetails): Partial<Record<DeliveryField, string>> {
  const problems: Partial<Record<DeliveryField, string>> = {}
  if (!d.name.trim()) problems.name = 'Enter your name'
  const phone = phoneProblem(d.phone, d.country)
  if (phone) problems.phone = phone
  if (d.email.trim() && !/^\S+@\S+\.\S+$/.test(d.email.trim())) problems.email = 'Enter a full email address, or leave it empty'
  if (!d.city.trim()) problems.city = 'Enter your city'
  if (!d.line1.trim()) problems.line1 = 'Enter your address'
  return problems
}

/** As the API takes it. */
export const deliveryBody = (d: DeliveryDetails) => ({
  name: d.name.trim(),
  phone: d.phone.trim(),
  email: d.email.trim() || null,
  address: {
    line1: d.line1.trim(),
    line2: d.line2.trim() || null,
    city: d.city.trim(),
    state: d.state.trim() || null,
    postalCode: d.postalCode.trim() || null,
    country: d.country,
  },
})

/** "Lahore, 1 to 2 days": how an order goes out. Null when it has no named delivery (free everywhere, collected in the shop). */
export function deliveryChosen(o: { shippingMethod?: string | null; deliveryMinDays: number | null; deliveryMaxDays: number | null }): string | null {
  const days = deliveryDays({ minDays: o.deliveryMinDays, maxDays: o.deliveryMaxDays })
  return [o.shippingMethod, days?.toLowerCase()].filter(Boolean).join(', ') || null
}
