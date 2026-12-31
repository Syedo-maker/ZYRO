// What a register keeps in this browser: the shop's prices for when the internet drops, sales not sent yet,
// and this device's own settings. The first two are in IndexedDB, because a sale kept must survive a reload,
// a crash and a closed tab.
import type { OfflineCatalog, OfflineSaleInput, PosSession, PosShift } from '../types/pos'

/** Enough to open the register on this device without asking ZYRO. */
export interface Kept {
  storeId: string
  session: PosSession
  shift: PosShift | null
  catalog: OfflineCatalog | null
}

export interface WaitingSale {
  clientRequestId: string
  storeId: string
  body: OfflineSaleInput
  /** Why ZYRO would not take it, when it answered. It is never thrown away. */
  error: string | null
}

let opened: Promise<IDBDatabase> | null = null
function db(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('zyro-register', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('kept', { keyPath: 'storeId' })
      req.result.createObjectStore('sales', { keyPath: 'clientRequestId' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  }).catch((err: unknown) => {
    opened = null
    throw err
  })
  return opened
}

/** Runs one request and answers when the whole transaction is safely on disk. */
async function run<T>(store: 'kept' | 'sales', mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await db()).transaction(store, mode)
  const req = ask(tx.objectStore(store))
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = tx.onabort = () => reject(tx.error ?? req.error)
  })
}

export const registerStore = {
  readKept: (storeId: string) => run<Kept | undefined>('kept', 'readonly', (s) => s.get(storeId)).catch(() => undefined),
  keep: (kept: Kept) => run('kept', 'readwrite', (s) => s.put(kept)).catch(() => undefined),
  /** On logging out: the prices and the shift go. Sales that were not sent yet stay until they are. */
  forget: () => run('kept', 'readwrite', (s) => s.clear()).catch(() => undefined),

  waiting: (storeId: string) =>
    run<WaitingSale[]>('sales', 'readonly', (s) => s.getAll()).then(
      (all) => all.filter((w) => w.storeId === storeId).sort((a, b) => a.body.soldAt.localeCompare(b.body.soldAt)),
      () => []
    ),
  /** Fails loudly: a sale that could not be kept must not look finished. */
  add: async (storeId: string, body: OfflineSaleInput) => {
    await run('sales', 'readwrite', (s) => s.put({ clientRequestId: body.clientRequestId, storeId, body, error: null } satisfies WaitingSale))
    void navigator.storage?.persist?.().catch(() => undefined)
  },
  mark: (sale: WaitingSale, error: string) => run('sales', 'readwrite', (s) => s.put({ ...sale, error })),
  sent: (clientRequestId: string) => run('sales', 'readwrite', (s) => s.delete(clientRequestId)),
}

/** This device's own settings. */
export interface DeviceSettings {
  locationId: string | null
  /** The width of the receipt paper, in millimetres. */
  paper: 80 | 58
  printAlways: boolean
}

const settingsKey = (storeId: string) => `zyro-register:${storeId}`
export function readDevice(storeId: string): DeviceSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey(storeId)) ?? '{}') as Partial<DeviceSettings>
    return { locationId: saved.locationId ?? null, paper: saved.paper === 58 ? 58 : 80, printAlways: saved.printAlways === true }
  } catch {
    return { locationId: null, paper: 80, printAlways: false }
  }
}
export function saveDevice(storeId: string, settings: DeviceSettings) {
  try {
    localStorage.setItem(settingsKey(storeId), JSON.stringify(settings))
  } catch {
    /* the choice holds until the page is reloaded */
  }
}
