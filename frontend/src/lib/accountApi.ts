import { apiFetch } from './apiClient'
import type { User } from '../types/api'

/** The signed-in person's own account, the same in the dashboard and in every shop. `storeId` is the shop they
 *  are at, so the link in an email can bring them back to it. */
export const accountDetailsApi = {
  setName: (name: string) => apiFetch<User>('/users/me', { method: 'PATCH', body: { name } }),
  changeEmail: (body: { email: string; password: string; storeId?: string }) => apiFetch<{ email: string }>('/auth/change-email', { method: 'POST', body }),
  changePassword: (body: { currentPassword: string; newPassword: string }) => apiFetch<void>('/auth/change-password', { method: 'POST', body }),
  /** Everywhere, for good. */
  remove: (password: string) => apiFetch<void>('/users/me', { method: 'DELETE', body: { password } }),
  sendLink: (storeId?: string) => apiFetch<{ email: string }>('/auth/resend-verification', { method: 'POST', body: { storeId } }),
  verifyEmail: (token: string) => apiFetch<{ email: string }>('/auth/verify-email', { method: 'POST', body: { token } }),
}
