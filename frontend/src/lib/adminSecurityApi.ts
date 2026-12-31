import { apiFetch } from './apiClient'

/** Platform admin security (2026-12): the security log, and the reset page's extra step. */

export interface SecurityEvent {
  id: string
  action: string
  email: string | null
  ipPrefix: string | null
  userAgent: string | null
  details: Record<string, string | number | boolean | null> | null
  createdAt: string
}

export const adminSecurityApi = {
  events: () => apiFetch<{ data: SecurityEvent[] }>(`/platform/security/events`, { method: 'GET' }),
  resetRequirements: (token: string) => apiFetch<{ secondFactor: boolean; adminPasswordRule: boolean }>(`/auth/reset-password/requirements?token=${encodeURIComponent(token)}`, { method: 'GET' }),
  site: () => apiFetch<{ uploadsDemoOnly: boolean; emailSetUp: boolean }>(`/site`, { method: 'GET' }),
}

/** What each security log entry means, in words. */
export const ACTION_LABELS: Record<string, string> = {
  'admin.created': 'Admin account made (terminal)',
  'admin.removed': 'Admin role taken away (terminal)',
  'admin.sign_in': 'Logged in',
  'admin.sign_in_failed': 'Failed sign-in',
  'admin.sign_out': 'Logged out',
  'admin.password_reset_requested': 'Password reset link asked for',
  'admin.password_reset': 'Password changed with a reset link',
  'admin.password_reset_terminal': 'Password changed (terminal)',
  'admin.two_factor_enabled': 'Two-step login turned on',
  'admin.two_factor_disabled_terminal': 'Two-step login turned off (terminal)',
  'admin.recovery_code_used': 'Recovery code used',
  'admin.recovery_codes_renewed': 'New recovery codes made',
}

export { cleanAppCode } from './twoFactorCode'
