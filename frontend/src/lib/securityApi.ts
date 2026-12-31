import { apiFetch } from './apiClient'

/** Two-step login of the signed-in account, and the devices it is logged in on. */
export interface TwoFactorStatus {
  /** Whether the server can do two-step login at all (TWO_FACTOR_KEY is set). */
  available: boolean
  enabled: boolean
  enabledAt: string | null
  recoveryCodesLeft: number
}

export interface LoggedInDevice {
  id: string
  /** The one asking. */
  current: boolean
  userAgent: string | null
  startedAt: string
  lastUsedAt: string
}

/** A second step: a 6-digit code from the app, or a recovery code. */
export type SecondFactor = { code: string } | { recoveryCode: string }

export const twoFactorApi = {
  status: () => apiFetch<TwoFactorStatus>('/users/me/two-factor', { method: 'GET' }),
  setup: (password: string) => apiFetch<{ secret: string; otpauthUri: string }>('/users/me/two-factor/setup', { method: 'POST', body: { password } }),
  enable: (code: string) => apiFetch<{ recoveryCodes: string[] }>('/users/me/two-factor/enable', { method: 'POST', body: { code } }),
  renewRecoveryCodes: (code: string) => apiFetch<{ recoveryCodes: string[] }>('/users/me/two-factor/recovery-codes', { method: 'POST', body: { code } }),
  disable: (password: string, factor: SecondFactor) => apiFetch<void>('/users/me/two-factor/disable', { method: 'POST', body: { password, ...factor } }),
}

export const devicesApi = {
  list: () => apiFetch<LoggedInDevice[]>('/auth/sessions', { method: 'GET' }),
  logOut: (id: string) => apiFetch<void>(`/auth/sessions/${id}`, { method: 'DELETE' }),
  logOutOthers: () => apiFetch<void>('/auth/sessions', { method: 'DELETE' }),
}

/** What was typed into the one box for either: an app code is six digits, a recovery code has letters in it. */
export const secondFactorOf = (typed: string): SecondFactor => (/^[\d\s]*$/.test(typed) ? { code: typed.replace(/\D/g, '') } : { recoveryCode: typed.trim() })
