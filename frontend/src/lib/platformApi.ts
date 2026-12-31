import { apiFetch } from './apiClient'
import { queryString } from './ordersApi'
import type { PaginationInfo } from '../types/api'
import type { BillingOverview } from '../types/billing'

/** ZYRO's own side: platform admins only, and never a shop's customers. The server checks both. */

export type HelpReason = 'domain_down' | 'stopped_selling' | 'plan_ending' | 'not_opened' | 'no_products'
export type ShopFilter = 'paid' | 'help' | 'paused'

/** Why a shop could use a hand. */
export const HELP_LABELS: Record<HelpReason, string> = {
  domain_down: 'Domain not working',
  stopped_selling: 'Stopped selling',
  plan_ending: 'Plan ends soon',
  not_opened: 'Ready, never opened',
  no_products: 'No products yet',
}

export interface PlatformMonth {
  /** "2027-01" */
  month: string
  newShops: number
  shopsThatSold: number
  orders: number
  aiCostUsd: number
}

export interface PlatformSummary {
  stores: number
  storesByPlan: Record<string, number>
  monthlyRecurringRevenue: number
  waiting: { planPayments: number; feedback: number; failedJobs: number | null; shopsToHelp: number }
  /** Twelve, oldest first; the last one is this month. */
  months: PlatformMonth[]
}

export interface PlatformShopRow {
  id: string
  name: string
  slug: string
  plan: string
  createdAt: string
  open: boolean
  paused: boolean
  help: HelpReason[]
  ordersThisMonth: number
}

export interface PlatformShop {
  id: string
  name: string
  slug: string
  url: string
  currency: string
  createdAt: string
  open: boolean
  deleteAt: string | null
  paused: { at: string; reason: string } | null
  help: HelpReason[]
  owner: { name: string | null; email: string; emailConfirmed: boolean; twoStep: boolean; lastSeenAt: string | null }
  team: number
  plan: { tier: 'FREE' | 'PRO' | 'BUSINESS'; name: string; paidUntil: string | null; paidWithStripe: boolean }
  usage: BillingOverview['usage']
  missing: string[]
  domain: { name: string; ready: boolean; failingSince: string | null } | null
  orders: { total: number; thisMonth: number }
  planPayments: { id: string; referenceCode: string; amountMinor: number; currency: string; status: string; submittedAt: string | null; periodEnd: string | null }[]
  activity: { id: string; who: string; what: string; createdAt: string }[]
}

export interface JobQueue {
  name: string
  waiting: number
  failed: number
  mayRetry: boolean
  failures: { id: string; why: string; at: string }[]
}

export const platformApi = {
  summary: () => apiFetch<PlatformSummary>('/platform/summary'),
  shops: (query: { q?: string; show?: string; limit: number; offset: number }) => apiFetch<{ data: PlatformShopRow[]; pagination: PaginationInfo }>(`/platform/tenants${queryString(query)}`),
  shop: (id: string) => apiFetch<PlatformShop>(`/platform/tenants/${id}`),
  givePlan: (id: string, plan: { plan: string; months: number; reason: string }) => apiFetch<void>(`/platform/tenants/${id}/plan`, { method: 'PUT', body: plan }),
  pause: (id: string, reason: string) => apiFetch<void>(`/platform/tenants/${id}/pause`, { method: 'PUT', body: { reason } }),
  unpause: (id: string) => apiFetch<void>(`/platform/tenants/${id}/pause`, { method: 'DELETE' }),
  removeTwoStep: (id: string) => apiFetch<void>(`/platform/tenants/${id}/two-factor`, { method: 'DELETE' }),
  jobs: () => apiFetch<{ data: JobQueue[] }>('/platform/jobs'),
  retryJobs: (queue: string) => apiFetch<{ count: number }>(`/platform/jobs/${queue}/retry`, { method: 'POST' }),
  clearJobs: (queue: string) => apiFetch<{ count: number }>(`/platform/jobs/${queue}/failed`, { method: 'DELETE' }),
}
