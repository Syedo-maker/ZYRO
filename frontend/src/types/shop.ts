// Mirrors the search, review, account, analytics and discount schemas in backend/openapi.yaml.
import type { PaginationInfo, Product } from './api'
import type { Order } from './commerce'

export type ProductSort = 'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'title'

export interface ProductQuery {
  q?: string
  category?: string
  /** A collection's id. */
  collection?: string
  minPrice?: number
  maxPrice?: number
  inStock?: boolean
  sort?: ProductSort
  limit?: number
  offset?: number
  /** Take the words literally: no spelling fixes, no alternatives, no search by meaning (Part F). */
  exact?: boolean
}

/**
 * How a search was understood, when it was not taken literally (Part F). Present only when the words
 * searched for differed from the words typed, so the shopper is told rather than quietly given
 * something else.
 */
export interface SearchInterpretation {
  /** exact and partial never appear here; those needed no explaining. */
  step: 'corrected' | 'synonym' | 'semantic' | 'exact' | 'partial'
  /** The whole query after spelling fixes, e.g. "ceramic mug". */
  correctedTo: string | null
  changes: { from: string; to: string }[]
  /** Extra words looked for, e.g. "kettle" for "ketli". */
  alsoSearched: string[]
}

export interface ProductPage {
  data: Product[]
  pagination: PaginationInfo
  interpretation?: SearchInterpretation
}

export interface CategoryCount {
  name: string
  count: number
  /** One of its products' pictures. */
  image: string | null
}

export interface Suggestion {
  id: string
  title: string
  category: string
}

// ---- Reviews ----

export type ReviewSort = 'newest' | 'oldest' | 'highest' | 'lowest'

export interface Review {
  id: string
  productId: string
  authorName: string
  rating: number
  title: string | null
  comment: string | null
  verifiedPurchase: boolean
  merchantReply: string | null
  merchantRepliedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface OwnReview extends Review {
  status: 'published' | 'hidden'
}

export interface ModerationReview extends OwnReview {
  productTitle: string
}

export interface ReviewPage {
  data: Review[]
  pagination: PaginationInfo
  averageRating: number | null
  reviewCount: number
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>
  myReview: OwnReview | null
}

export interface ReviewInput {
  rating: number
  title?: string
  comment?: string
}

// ---- Customer account ----

export interface MyOrdersPage {
  data: Order[]
  pagination: PaginationInfo
}

// ---- Analytics ----

export interface ChannelFigures {
  orders: number
  grossSales: number
  refunds: number
  netSales: number
}

export interface AnalyticsSummary {
  range: { from: string; to: string; days: number; tzOffsetMinutes: number }
  currency: string
  generatedAt: string
  cached: boolean
  totals: {
    orders: number
    grossSales: number
    discountsGiven: number
    taxCollected: number
    shippingCharged: number
    refunds: { count: number; total: number }
    netSales: number
    averageOrderValue: number
    unitsSold: number
    productMargin: number
    costCoveragePercent: number
    newCustomers: number
  }
  byChannel: (ChannelFigures & { channel: 'online' | 'pos'; averageOrderValue: number; shareOfNetSales: number })[]
  daily: { date: string; online: ChannelFigures; pos: ChannelFigures; netSales: number }[]
  topProducts: {
    productId: string
    title: string
    unitsSold: number
    revenue: number
    unitsOnline: number
    unitsPos: number
    productMargin: number | null
  }[]
  /** Revenue per product category, largest first; the rest summed as "Other". */
  byCategory: { category: string; revenue: number; unitsSold: number }[]
}

interface Waiting {
  orders: number
  amount: number
}

/** Money on the day it moved, and what is still owed now. */
export interface MoneyReport {
  currency: string
  received: number
  refunded: number
  kept: number
  byMethod: { method: 'cash' | 'card' | 'cod' | 'bank_transfer' | 'stripe' | 'gateway' | 'other'; received: number; refunded: number; kept: number }[]
  owedNow: { total: number; cashWithCourier: Waiting; cashToSend: Waiting; transferToCheck: Waiting; transferAwaited: Waiting }
}

/** Abandoned-cart recovery emails over the store's whole history. */
export interface CartRecoveryPerformance {
  /** False while the platform's email sending is not set up: no reminders go out until it is. */
  emailConfigured: boolean
  sent: number
  /** Always 0 today: email opens and clicks are not tracked yet. */
  opened: number
  clicked: number
  converted: number
  conversionRate: number
}

// ---- Discount codes ----

export type DiscountStatus = 'active' | 'inactive' | 'scheduled' | 'expired' | 'used_up'
export type DiscountType = 'percentage' | 'fixed' | 'free_shipping' | 'buy_x_get_y'

export interface DiscountCode {
  id: string
  /** What shoppers type, or the name they see when it applies by itself. */
  code: string
  automatic: boolean
  type: DiscountType
  /** 0 for free delivery and buy and get. */
  value: number
  buyQuantity: number | null
  getQuantity: number | null
  /** Buy and get: the products that count; empty for all. */
  productIds: string[]
  oncePerCustomer: boolean
  startsAt: string | null
  minSubtotal: number | null
  usageLimit: number | null
  expiresAt: string | null
  usageCount: number
  active: boolean
  status: DiscountStatus
  createdAt: string
}

export interface DiscountInput {
  code: string
  automatic?: boolean
  type: DiscountType
  value?: number
  buyQuantity?: number
  getQuantity?: number
  productIds?: string[]
  oncePerCustomer?: boolean
  startsAt?: string
  minSubtotal?: number
  usageLimit?: number
  expiresAt?: string
}

export interface DiscountUpdate {
  active?: boolean
  usageLimit?: number | null
  startsAt?: string | null
  expiresAt?: string | null
  minSubtotal?: number | null
}

// ---- AI content tools (Phase 4, Module 6) ----

export interface AiUsageQuota {
  month: string
  generationsUsed: number
  generationsLimit: number
  chatMessagesUsed: number
  chatMessagesLimit: number
  /** Credits from bought AI packs, spent only after the monthly allowance is used up. */
  topUpGenerations: number
  topUpChatMessages: number
  /** The plan the allowance comes from, e.g. "Free". */
  plan: string
}

export interface AiDescriptionDraft {
  id: string
  productId: string
  status: 'draft' | 'published'
  content: string
  model: string
  editedByMerchant: boolean
}

export interface ReviewSummary {
  text: string
  model: string
  generatedAt: string
  reviewCountAtGeneration: number
}

export interface ReviewSummaryStatus {
  summary: ReviewSummary | null
  currentReviewCount: number
  stale: boolean
}

export type MarketingChannel = 'social_post' | 'email' | 'ad_headlines'
export type MarketingTone = 'friendly' | 'professional' | 'playful' | 'luxury'

export interface MarketingCopyInput {
  channel: MarketingChannel
  tone: MarketingTone
  notes?: string
}

export interface MarketingCopy {
  channel: MarketingChannel
  tone: MarketingTone
  text: string
}

export interface AutoTagSuggestion {
  category: string
  tags: string[]
}

export interface SeoMetadataSuggestion {
  seoTitle: string
  seoDescription: string
}

// ---- AI Shopping Assistant (Phase 5, Module 3) ----

export interface AssistantChatResponse {
  conversationId: string
  reply: string
  suggestedProducts: Product[]
}
