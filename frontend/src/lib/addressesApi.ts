import { apiFetch } from './apiClient'
import type { DeliveryDetails } from './delivery'

/** An address a signed-in shopper used before. */
export interface SavedAddress {
  id: string
  name: string
  phone: string
  line1: string
  line2: string | null
  city: string
  state: string | null
  postalCode: string | null
  country: string
}

export const addressesApi = {
  /** Last used first. */
  list: () => apiFetch<SavedAddress[]>('/users/me/addresses'),
  remove: (id: string) => apiFetch<void>(`/users/me/addresses/${id}`, { method: 'DELETE' }),
}

export const addressLine = (a: SavedAddress) => [a.line2, a.line1, a.city, a.state, a.postalCode].filter(Boolean).join(', ')

/** A kept address as the checkout form holds it. */
export const fromSaved = ({ id: _, line2, state, postalCode, ...a }: SavedAddress, email: string): DeliveryDetails => ({ ...a, email, line2: line2 ?? '', state: state ?? '', postalCode: postalCode ?? '' })
