// Mirrors the customer, draft order, return, tracking and search schemas in backend/openapi.yaml.
import type { Fulfilment, OrderPayment, OrderShipment, OrderStatus, PaymentState, ReturnRequest, ShippingAddress } from './commerce'

export interface CustomerRow {
  id: string
  name: string | null
  email: string | null
  phone: string | null
  tags: string[]
  /** Orders that were not cancelled. */
  orders: number
  /** Paid, less what was refunded. */
  spent: number
  lastOrderAt: string | null
  createdAt: string
}

export interface Customer extends CustomerRow {
  currency: string
  note: string | null
  /** They sign in with this email, so only they can change it. */
  hasAccount: boolean
  /** Emails about offers: agreed to, stopped by them, or never asked. */
  offers: 'agreed' | 'stopped' | 'none'
  /** Where they had orders sent, newest first. */
  addresses: (ShippingAddress & { name: string | null })[]
}

export interface CustomerInput {
  /** They told the shop they want its emails about offers, or no longer do. */
  offers?: boolean
  name?: string | null
  email?: string | null
  phone?: string | null
  note?: string | null
  tags?: string[]
}

export type CustomerSort = 'last_order' | 'spent' | 'orders' | 'newest'

export interface DraftInput {
  customerId?: string | null
  name?: string | null
  email?: string | null
  phone?: string | null
  address?: { line1: string; line2: string; city: string; state: string; postalCode: string; country: string } | null
  items: { productId: string; variantId?: string | null; quantity: number }[]
  shippingAmount: number
  discountAmount: number
  discountReason?: string | null
  note?: string | null
  tags?: string[]
}

export interface DraftOrder extends Omit<DraftInput, 'address' | 'items' | 'tags'> {
  id: string
  status: 'open' | 'placed'
  orderId: string | null
  address: Partial<ShippingAddress> | null
  /** Priced as they would sell now; `title` is null for a product that was deleted. */
  items: { productId: string; variantId: string; quantity: number; title: string | null; image: string | null; unitPrice: number; stock: number; available: boolean; lineTotal: number }[]
  tags: string[]
  subtotal: number
  taxAmount: number
  taxIncluded: boolean
  total: number
  currency: string
  updatedAt: string
}

/** How the customer pays for an order the shop writes. */
export type DraftPayment = 'cod' | 'bank_transfer' | 'paid_cash' | 'paid_other'

export interface ReturnRow extends ReturnRequest {
  orderId: string
  orderNumber: number
  customerName: string | null
}

/** What anyone holding the tracking link may see. */
export interface TrackedOrder {
  storeId: string
  shop: { name: string; logoUrl: string | null; contactEmail: string | null; contactPhone: string | null }
  orderId: string
  orderNumber: number
  placedAt: string
  status: OrderStatus
  paymentStatus: PaymentState
  fulfilment: Fulfilment
  paymentMethod: OrderPayment['method'] | null
  name: string | null
  city: string | null
  items: { id: string; title: string; quantity: number; lineTotal: number; returnable: number }[]
  subtotal: number
  discountAmount: number
  shippingAmount: number
  taxAmount: number
  taxIncluded: boolean
  deliveryMinDays: number | null
  deliveryMaxDays: number | null
  total: number
  refundedAmount: number
  currency: string
  shipments: OrderShipment[]
  returnRequests: ReturnRequest[]
  /** Where to send the money, while a transfer is still owed. */
  payTo: { bankName: string | null; accountName: string | null; accountNumber: string | null; instructions: string | null } | null
  receipt: { status: string; reason: string | null } | null
}

export interface SearchResults {
  orders: { id: string; orderNumber: number; status: OrderStatus; total: number; currency: string; customerName: string | null; createdAt: string }[]
  customers: { id: string; name: string | null; email: string | null; phone: string | null }[]
  products: { id: string; title: string; sku: string | null; price: number; image: string | null }[]
}
