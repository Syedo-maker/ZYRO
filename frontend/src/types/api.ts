// Mirrors the relevant schemas in backend/openapi.yaml.

export interface User {
  id: string
  email: string
  name: string | null
  /** They showed that the email is theirs. Only /users/me reports this and the next one. */
  emailVerified?: boolean
  /** The address they asked to change to, until its link is used. */
  pendingEmail?: string | null
  /** True for a platform operator (can open the platform view). Only /users/me reports it. */
  platformAdmin?: boolean
  /**
   * Which experience this user last chose, "shopper" or "owner" (Issue 2). A routing hint only:
   * what they may actually do is decided per request and per shop by the server, never by this.
   */
  preferredExperience?: 'shopper' | 'owner' | null
}

export interface Store {
  id: string
  name: string
  slug: string
  logoUrl: string | null
  themeColor: string | null
}

export interface AuthSession {
  accessToken: string
  user: User
}

export interface Product {
  id: string
  storeId: string
  title: string
  description: string
  /** The full price (MRP), shown struck through when there is a discount. */
  actualPrice: number
  /** How the owner set the discount: money off ("Rs 200 off") or a percentage ("15% off"); null for none. */
  discountType: 'amount' | 'percent' | null
  /** The amount or the percentage as set; null for no discount. */
  discountValue: number | null
  /** The money taken off the MRP; 0 for no discount. actualPrice - discountAmount = salePrice. */
  discountAmount: number
  /** The sale price when discounted, null otherwise. From before the discount modes; prefer the fields above. */
  discountPrice: number | null
  /** What customers pay: the cart, checkout and orders use this. */
  salePrice: number
  /** Whole percent below the MRP, whatever the discount type; null when there is none. */
  discountPercent: number | null
  /** The sale price under its name from before the three prices. Prefer salePrice. */
  price: number
  /** Units the shop can send now, of all its options together. */
  stock: number
  status: ProductStatus
  /** What the shopper chooses between; empty for a product sold in one form. */
  options: ProductOption[]
  variants: ProductVariant[]
  /** The options have different prices, and the product's own is the lowest: show "From". */
  priceVaries: boolean
  sku?: string | null
  taxable?: boolean
  /** The store's category; null only for a product listed before categories existed and not yet migrated. */
  categoryId: string | null
  /** The category's name, kept in step with it by the server. */
  category: string
  images: string[]
  /** Often filled from an AI auto-tag suggestion; the suggestion itself never writes here. */
  tags: string[]
  seoTitle?: string | null
  seoDescription?: string | null
  /** Mean of the published reviews (two decimals), or null when there are none. */
  averageRating?: number | null
  reviewCount?: number
  aiDescriptionStatus: 'draft' | 'published' | null
}

/** Only an active product is shown to shoppers and at the register. */
export type ProductStatus = 'active' | 'draft' | 'archived'

export interface ProductOption {
  name: string
  values: string[]
}

/** One combination that is sold, such as "Red, L". */
export interface ProductVariant {
  id: string
  title: string
  /** One value for each option, in the options' order. */
  values: string[]
  actualPrice: number
  salePrice: number
  sku: string | null
  /** One of the product's pictures. */
  image: string | null
  stock: number
}

/** A product as the shop's own team sees it. */
export interface OwnerProduct extends Omit<Product, 'variants'> {
  variants: (ProductVariant & { costPrice: number | null; stockElsewhere: number })[]
  costPrice: number | null
  /** Units at the shop's other locations. */
  stockElsewhere: number
  updatedAt: string
}

export interface ProductInput {
  title: string
  description?: string
  /** The full price (MRP). */
  actualPrice: number
  /** Money off or a percentage off; null with discountValue for no discount (on an edit, that removes one). */
  discountType: 'amount' | 'percent' | null
  /** At least 0 and less than the MRP (or under 100%); the selling price must stay above zero. */
  discountValue: number | null
  /** Left out: unchanged. */
  stock?: number
  status?: ProductStatus
  /** Two empty lists for a product sold in one form. */
  options?: ProductOption[]
  variants?: { id?: string; values: string[]; actualPrice: number; sku: string | null; costPrice: number | null; image?: string; stock?: number }[]
  /** What it costs the shop; null for not known. */
  costPrice?: number | null
  /** Scanned at the register; unique per store. Null removes it. */
  sku?: string | null
  taxable?: boolean
  /** One of the store's active categories, chosen from the dropdown; never typed. */
  categoryId: string
  images?: string[]
  tags?: string[]
  seoTitle?: string
  seoDescription?: string
}

/** One of a store's own product categories. */
export interface Category {
  id: string
  /** As the owner typed it. */
  name: string
  active: boolean
  /** How many of the store's products are in it. */
  productCount: number
}

export interface PaginationInfo {
  total: number
  limit: number
  offset: number
}

export interface ProductListResponse {
  data: Product[]
  pagination: PaginationInfo
}

export type CollectionField = 'category' | 'tag' | 'title' | 'price_below' | 'price_above' | 'discounted'

/** Products grouped for shoppers. */
export interface ShopCollection {
  id: string
  title: string
  description: string
  image: string | null
  productCount: number
}

/** A collection as the shop's team sees it: with how it is put together. */
export interface OwnerCollection extends ShopCollection {
  /** Its own picture; `image` falls back to a product's. */
  ownImage: string | null
  kind: 'chosen' | 'rules'
  productIds: string[]
  /** The chosen products; only when one collection is asked for. */
  products?: { id: string; title: string; image: string | null }[]
  match: 'all' | 'any'
  rules: { field: CollectionField; value: string | null }[]
  visible: boolean
}

export interface CollectionInput {
  title: string
  description: string
  image: string | null
  kind: 'chosen' | 'rules'
  productIds: string[]
  match: 'all' | 'any'
  rules: { field: CollectionField; value: string | null }[]
  visible: boolean
}
