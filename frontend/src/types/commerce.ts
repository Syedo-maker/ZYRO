// Mirrors the cart, checkout, order and shipping schemas in backend/openapi.yaml.
import type { Store } from './api'
import type { DiscountType } from './shop'
import type { PublishedTheme } from '../lib/storeTheme'

export interface StoreProfile extends Store {
  currency: string
  description?: string | null
  /** Whether shoppers can pay by card here (the platform's Stripe is set up). */
  cardPayments?: boolean
  /** False: only its own team sees it, and it takes no orders. */
  open?: boolean
  /** The shop's own domain while it works; its ZYRO address leads there. */
  domain?: string | null
  /** The links the owner chose for the menu; null shows the categories. `path` follows the shop's own address. */
  menu?: { title: string; path: string }[] | null
  /** The pages the shop wrote. */
  pages?: { slug: string; title: string }[]
  /** The store's published theme (Store Themes); null or absent means Zyro's default look. Never a draft. */
  theme?: PublishedTheme | null
}

export interface CartItem {
  /** The line: the product, or the product with the option chosen. */
  id: string
  productId: string
  variantId: string
  variantTitle: string | null
  /** With the option: "Cotton shirt (Red, L)". */
  title: string
  imageUrl: string | null
  quantity: number
  unitPrice: number
  lineTotal: number
  availableStock: number
}

export interface Cart {
  items: CartItem[]
  subtotal: number
  currency: string
}

export interface ShippingZone {
  id: string
  name: string
  /** The cities it covers; none means everywhere no other area names. */
  cities: string[]
  rateAmount: number
  /** Free when the goods come to at least this; null for never. */
  freeAbove: number | null
  minDays: number | null
  maxDays: number | null
}

export type ShippingZoneInput = Omit<ShippingZone, 'id'>

/** An area that covers the shopper's city, with what it costs for this cart. */
export type DeliveryOption = Omit<ShippingZone, 'cities'> & { amount: number }

export interface Quote {
  currency: string
  /** The code typed, or the shop's automatic discount that takes off most. */
  discount?: { code: string; automatic: boolean; type: DiscountType; value: number } | null
  subtotal: number
  discountAmount: number
  taxAmount: number
  /** The prices already hold the tax: it is shown, not added. */
  taxIncluded: boolean
  shippingAmount: number
  /** What delivery to the city costs; before a city is given, every area of the shop. */
  delivery: { delivers: boolean; options: DeliveryOption[]; chosenId: string | null }
  total: number
}

export type OrderStatus = 'pending' | 'paid' | 'fulfilled' | 'completed' | 'cancelled' | 'refunded'
export type SalesChannel = 'online' | 'pos'
export type ShipmentStatus = 'pending' | 'shipped' | 'delivered' | 'cancelled'

/** Whether the money is in, apart from the order's own status. */
export type PaymentState = 'unpaid' | 'none' | 'paid' | 'partially_refunded' | 'refunded'
/** Whether the goods have left. */
export type Fulfilment = 'not_needed' | 'unshipped' | 'partial' | 'shipped' | 'delivered'

export interface OrderItem {
  id: string
  productId: string
  productTitleSnapshot: string
  /** The price paid per unit. */
  unitPrice: number
  /** The product's MRP and its own discount per unit at the time of sale; unitMrp - unitDiscount = unitPrice. */
  unitMrp: number
  unitDiscount: number
  quantity: number
  /** Units already refunded or returned. */
  returnedQuantity: number
  shippedQuantity: number
  /** Units not sent and not packed yet. */
  toShipQuantity: number
  refundableUnshipped: number
  refundableShipped: number
  lineTotal: number
}

export interface ShippingAddress {
  line1: string | null
  line2: string | null
  city: string | null
  state: string | null
  postalCode: string | null
  country: string | null
  phone?: string | null
}

export interface OrderPayment {
  id: string
  /** cod, bank_transfer and gateway are the local ways to pay (Part E). */
  method: 'cash' | 'card' | 'stripe' | 'other' | 'cod' | 'bank_transfer' | 'gateway'
  amount: number
  status: 'pending' | 'succeeded' | 'failed' | 'refunded'
}

export interface OrderRefund {
  id: string
  paymentId: string
  amount: number
  method: OrderPayment['method']
  reason: string | null
  restocked: boolean
  /** The units it covered; empty when only an amount was given back. */
  items: { title: string; quantity: number }[]
  createdAt: string
}

export interface OrderShipment {
  id: string
  carrier: string | null
  trackingNumber: string | null
  status: ShipmentStatus
  shippedAt: string | null
  deliveredAt: string | null
  items: { orderItemId: string; title: string; quantity: number }[]
}

export type OrderEventType =
  | 'placed'
  | 'payment_received'
  | 'payment_refused'
  | 'shipped'
  | 'shipment_changed'
  | 'delivered'
  | 'refunded'
  | 'cancelled'
  | 'note'
  | 'return_requested'
  | 'return_approved'
  | 'return_declined'

export interface OrderEvent {
  id: string
  type: OrderEventType
  message: string | null
  data: {
    amount?: number
    reason?: string | null
    reply?: string
    carrier?: string | null
    trackingNumber?: string | null
    items?: { title: string; quantity: number }[]
  } | null
  /** Null when the shopper or ZYRO itself did it. */
  by: string | null
  createdAt: string
}

export interface OrderEmail {
  id: string
  kind: string
  to: string
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped'
  sentAt: string | null
  createdAt: string
}

export type ReturnStatus = 'requested' | 'approved' | 'declined' | 'closed'

export interface ReturnRequest {
  id: string
  status: ReturnStatus
  reason: string
  reply: string | null
  items: { orderItemId: string; title: string; quantity: number }[]
  createdAt: string
  decidedAt: string | null
}

export interface Order {
  id: string
  storeId: string
  orderNumber: number
  channel: SalesChannel
  status: OrderStatus
  paymentStatus: PaymentState
  paidAmount: number
  refundedAmount: number
  fulfilment: Fulfilment
  /** The shop's own labels; never sent to a shopper. */
  tags?: string[]
  /** Opens the public tracking page, /track/<token>. */
  trackingToken: string
  customerId?: string | null
  customer: { name: string | null; email: string | null; phone: string | null } | null
  guestEmail: string | null
  shippingName: string | null
  shippingAddress: ShippingAddress | null
  subtotal: number
  discountAmount: number
  /** The discount code the order used, when it used one. */
  discountCode?: string | null
  taxAmount: number
  taxIncluded: boolean
  /** The delivery chosen, and the days it promised. */
  shippingMethod: string | null
  deliveryMinDays: number | null
  deliveryMaxDays: number | null
  shippingAmount: number
  total: number
  currency: string
  /** Items taken back from an in-store sale (whole-order refunds are in `refunds`). */
  returns?: { id: string; amount: number }[]
  /** What the shopper saved on the products' own discounts (MRP minus price, every unit bought), for "you saved". */
  savings: number
  items: OrderItem[]
  payments: OrderPayment[]
  refunds: OrderRefund[]
  shipments: OrderShipment[]
  /** A card refund that was sent and never answered. */
  refundInProgress?: { amount: number; startedAt: string } | null
  createdAt: string
}

/** One order as the shop's staff see it on its own page. */
export interface OrderDetail extends Order {
  events: OrderEvent[]
  emails: OrderEmail[]
  returnRequests: ReturnRequest[]
}

export interface OrderListResponse {
  data: Order[]
  pagination: { total: number; limit: number; offset: number }
}

export interface OrderListFilters {
  status?: OrderStatus
  channel?: SalesChannel
  /** What looks at payment and shipping together. */
  view?: 'to_ship' | 'unpaid' | 'shipped'
  tag?: string
  customerId?: string
  q?: string
  limit?: number
  offset?: number
}

export type CheckoutState = 'pending' | 'completed' | 'expired' | 'refunded' | 'failed'

export interface CheckoutSessionStatus {
  state: CheckoutState
  order: {
    orderNumber: number
    trackingToken: string
    status: OrderStatus
    total: number
    currency: string
    email: string | null
    shippingName: string | null
    items: { title: string; quantity: number; lineTotal: number }[]
    /** What the shopper saved on the products' own discounts; 0 for none. */
    savings: number
  } | null
}
