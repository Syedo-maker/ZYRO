import { apiFetch } from './apiClient'
import type { UsageFigure } from '../types/billing'

/** all; repeat: ordered twice or more; away: no order for 90 days; tag:NAME. */
export type Audience = string

export interface CampaignInput {
  subject: string
  body: string
  audience: Audience
  discountCodeId: string | null
}

export interface Campaign extends CampaignInput {
  id: string
  discountCode: string | null
  status: 'draft' | 'sending' | 'sent'
  createdAt: string
  sentAt: string | null
  /** Null for a draft. Orders and sales are what its readers bought in the week after. */
  results: { recipients: number; sent: number; failed: number; orders: number; sales: number } | null
}

export interface CampaignGroups {
  groups: { audience: Audience; people: number }[]
  allowance: UsageFigure
  /** False when the platform cannot send emails yet. */
  emailReady: boolean
}

export const campaignsApi = {
  list: (storeId: string) => apiFetch<{ currency: string; data: Campaign[] }>(`/stores/${storeId}/campaigns`),
  groups: (storeId: string) => apiFetch<CampaignGroups>(`/stores/${storeId}/campaigns/groups`),
  get: (storeId: string, id: string) => apiFetch<Campaign>(`/stores/${storeId}/campaigns/${id}`),
  create: (storeId: string, body: CampaignInput) => apiFetch<Campaign>(`/stores/${storeId}/campaigns`, { method: 'POST', body }),
  update: (storeId: string, id: string, body: CampaignInput) => apiFetch<Campaign>(`/stores/${storeId}/campaigns/${id}`, { method: 'PUT', body }),
  remove: (storeId: string, id: string) => apiFetch<void>(`/stores/${storeId}/campaigns/${id}`, { method: 'DELETE' }),
  preview: (storeId: string, body: CampaignInput) => apiFetch<{ html: string }>(`/stores/${storeId}/campaigns/preview`, { method: 'POST', body }),
  test: (storeId: string, id: string) => apiFetch<{ to: string }>(`/stores/${storeId}/campaigns/${id}/test`, { method: 'POST' }),
  send: (storeId: string, id: string) => apiFetch<Campaign>(`/stores/${storeId}/campaigns/${id}/send`, { method: 'POST' }),
}

/** A group in the shop's words. */
export function groupName(audience: Audience): string {
  if (audience === 'repeat') return 'Ordered twice or more'
  if (audience === 'away') return 'No order for 90 days'
  return audience.startsWith('tag:') ? `Tagged ${audience.slice(4)}` : 'Everyone who agreed'
}

export const peopleText = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'customer' : 'customers'}`
