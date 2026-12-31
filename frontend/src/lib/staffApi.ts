import { apiFetch } from './apiClient'

export type Role = 'cashier' | 'manager'

export interface StaffMember {
  id: string
  userId: string
  email: string
  /** "custom": permissions given through the API that match neither role. */
  role: Role | 'custom'
  permissions: string[]
}

export interface StaffInvite {
  id: string
  email: string
  role: Role
  expired: boolean
}

export const staffApi = {
  list: (storeId: string) => apiFetch<StaffMember[]>(`/stores/${storeId}/staff`),
  setRole: (storeId: string, id: string, role: Role) => apiFetch(`/stores/${storeId}/staff/${id}`, { method: 'PATCH', body: { role } }),
  remove: (storeId: string, id: string) => apiFetch(`/stores/${storeId}/staff/${id}`, { method: 'DELETE' }),
  invites: (storeId: string) => apiFetch<StaffInvite[]>(`/stores/${storeId}/staff/invites`),
  /** Sending to the same email again replaces its link. */
  invite: (storeId: string, email: string, role: Role) => apiFetch<StaffInvite>(`/stores/${storeId}/staff/invites`, { method: 'POST', body: { email, role } }),
  cancelInvite: (storeId: string, id: string) => apiFetch(`/stores/${storeId}/staff/invites/${id}`, { method: 'DELETE' }),
  /** For the person holding the link. */
  readInvite: (token: string) => apiFetch<{ shop: string; email: string; role: Role; needsPassword: boolean }>(`/auth/invite?token=${encodeURIComponent(token)}`),
  join: (body: { token: string; name?: string; password?: string }) => apiFetch<{ storeId: string; email: string; role: Role }>('/auth/invite', { method: 'POST', body }),
}
