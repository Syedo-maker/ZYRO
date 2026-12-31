import type { ReactNode } from 'react'
import { Alert } from '../../../components/ui/Alert'
import { useAuth } from '../../../context/AuthContext'

/** ZYRO's own pages. The server refuses anyone else; this only spares them an empty page. */
export function PlatformOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return user?.platformAdmin ? <>{children}</> : <Alert tone="info">Platform administrators only.</Alert>
}
