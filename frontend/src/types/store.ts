export interface MyStore {
  id: string
  name: string
  slug: string
  logoUrl: string | null
  themeColor: string | null
  role: 'owner' | 'staff'
  /** When it will be deleted, if its owner asked for that. */
  deleteAt: string | null
  /** Why ZYRO keeps it closed, while it does. */
  pausedReason: string | null
  /** What this user may do here ("products_write", ...): everything for the owner. See lib/permissions.ts. */
  permissions: string[]
}
