import { apiFetch } from './apiClient'

/** Platform admin security (2026-12): two-step login, recovery codes, the security log, and the reset page's extra step. */

export interface TwoFactorStatus {
  /** Whether the server can do two-step login at all (TWO_FACTOR_KEY is set). */
  available: boolean
  enabled: boolean
  enabledAt: string | null
  recoveryCodesLeft: number
}

export interface SecurityEvent {
  id: string
  action: string
  email: string | null
  ipPrefix: string | null
  userAgent: string | null
  details: Record<string, string | number | boolean | null> | null
  createdAt: string
}

/** A second step: a 6-digit code from the app, or a recovery code. */
export type SecondFactor = { code: string } | { recoveryCode: string }

export const adminSecurityApi = {
  status: () => apiFetch<TwoFactorStatus>(`/platform/security/two-factor`, { method: 'GET' }),
  setup: () => apiFetch<{ secret: string; otpauthUri: string }>(`/platform/security/two-factor/setup`, { method: 'POST' }),
  enable: (code: string) => apiFetch<{ recoveryCodes: string[] }>(`/platform/security/two-factor/enable`, { method: 'POST', body: { code } }),
  renewRecoveryCodes: (code: string) => apiFetch<{ recoveryCodes: string[] }>(`/platform/security/two-factor/recovery-codes`, { method: 'POST', body: { code } }),
  events: () => apiFetch<{ data: SecurityEvent[] }>(`/platform/security/events`, { method: 'GET' }),
  resetRequirements: (token: string) => apiFetch<{ secondFactor: boolean; adminPasswordRule: boolean }>(`/auth/reset-password/requirements?token=${encodeURIComponent(token)}`, { method: 'GET' }),
  site: () => apiFetch<{ uploadsDemoOnly: boolean; emailSetUp: boolean }>(`/site`, { method: 'GET' }),
}

/** What each security log entry means, in words. */
export const ACTION_LABELS: Record<string, string> = {
  'admin.created': 'Admin account made (terminal)',
  'admin.removed': 'Admin role taken away (terminal)',
  'admin.sign_in': 'Signed in',
  'admin.sign_in_failed': 'Failed sign-in',
  'admin.sign_out': 'Signed out',
  'admin.password_reset_requested': 'Password reset link asked for',
  'admin.password_reset': 'Password changed with a reset link',
  'admin.password_reset_terminal': 'Password changed (terminal)',
  'admin.two_factor_enabled': 'Two-step login turned on',
  'admin.two_factor_disabled_terminal': 'Two-step login turned off (terminal)',
  'admin.recovery_code_used': 'Recovery code used',
  'admin.recovery_codes_renewed': 'New recovery codes made',
}

export { cleanAppCode } from './twoFactorCode'
