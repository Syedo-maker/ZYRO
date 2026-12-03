import { apiDownload, apiFetch } from './apiClient'
import type { FeedbackStatus, FeedbackType } from './feedback'

/** Send feedback (2026-12): sending from any page, and the platform admins' inbox. */

export interface FeedbackItem {
  id: string
  rating: number
  type: FeedbackType
  message: string
  contactEmail: string | null
  accountEmail: string | null
  pagePath: string
  appVersion: string
  status: FeedbackStatus
  adminNote: string | null
  createdAt: string
  updatedAt: string
}

export interface FeedbackSummary {
  total: number
  averageRating: number | null
  byStatus: Record<FeedbackStatus, number>
  byType: Record<FeedbackType, number>
}

export interface FeedbackPage {
  items: FeedbackItem[]
  total: number
  limit: number
  offset: number
  summary: FeedbackSummary
}

export interface SendFeedbackInput {
  rating: number
  type: FeedbackType
  message: string
  contactEmail?: string
  pagePath: string
  appVersion: string
  /** The hidden field; people leave it empty. */
  website?: string
}

export const feedbackApi = {
  send: (body: SendFeedbackInput) => apiFetch<{ received: boolean }>(`/feedback`, { method: 'POST', body }),
  /** `query` is built by filterQuery (lib/feedback.ts). */
  list: (query: string) => apiFetch<FeedbackPage>(`/platform/feedback${query}`, { method: 'GET' }),
  get: (id: string) => apiFetch<FeedbackItem>(`/platform/feedback/${id}`, { method: 'GET' }),
  update: (id: string, body: { status?: FeedbackStatus; adminNote?: string | null }) => apiFetch<FeedbackItem>(`/platform/feedback/${id}`, { method: 'PATCH', body }),
  exportCsv: (query: string) => apiDownload(`/platform/feedback/export.csv${query}`),
}
