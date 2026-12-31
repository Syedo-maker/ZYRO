import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from './apiClient'

/** Whether the shop is open, and what is left before it can be. "email" is there only when the platform can send emails. */
export interface StoreSetup {
  open: boolean
  canOpen: boolean
  steps: { id: 'product' | 'payment' | 'delivery' | 'email'; done: boolean; required: boolean }[]
}

export const setupApi = {
  get: (storeId: string) => apiFetch<StoreSetup>(`/stores/${storeId}/setup`),
  setOpen: (storeId: string, open: boolean) => apiFetch<StoreSetup>(`/stores/${storeId}/open`, { method: 'PUT', body: { open } }),
}

/**
 * The owner's shop setup; null while it loads, and for anyone else. Read again when they come back to this
 * tab: an email is confirmed in another one.
 */
export function useStoreSetup(storeId: string | undefined, isOwner: boolean) {
  const [read, setRead] = useState<{ storeId: string; setup: StoreSetup } | null>(null)
  const [error, setError] = useState<unknown>(null)
  const load = useCallback(() => {
    if (!storeId || !isOwner) return
    setupApi.get(storeId).then((setup) => setRead({ storeId, setup }), setError)
  }, [storeId, isOwner])
  useEffect(() => {
    load()
    const onReturn = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [load])
  // Never the last store's, for someone who switches between two.
  const setup = read && read.storeId === storeId ? read.setup : null
  const setSetup = (next: StoreSetup) => storeId && setRead({ storeId, setup: next })
  return { setup, setSetup, error }
}
