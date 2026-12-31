// Keeps the register's own page and files in this browser, so that reloading it without the internet still opens it.
// It looks after /pos only. Everything ZYRO answers itself (/api) always goes over the network: the register keeps
// its prices and unsent sales in IndexedDB (src/lib/registerStore.ts).
const CACHE = 'zyro-register'
const PAGE = '/pos'

/** The page and the files it needs, as they are in the version that is live now. Older ones go. */
async function keep() {
  const [page, list] = await Promise.all([fetch(PAGE, { cache: 'no-cache' }), fetch('/register-files.json', { cache: 'no-cache' })])
  if (!page.ok || !list.ok) return
  const files = await list.json()
  const cache = await caches.open(CACHE)
  const kept = (await cache.keys()).map((r) => new URL(r.url).pathname)
  await cache.addAll(files.filter((f) => !kept.includes(f)))
  await cache.put(PAGE, page)
  await Promise.all(kept.filter((f) => f !== PAGE && !files.includes(f)).map((f) => cache.delete(f)))
}

self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(keep())
})
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('message', (e) => {
  if (e.data === 'keep') e.waitUntil(keep().catch(() => undefined))
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  if (e.request.mode === 'navigate') {
    const live = fetch(e.request, { signal: AbortSignal.timeout(8000) })
    e.respondWith(live.catch(async () => (await caches.match(PAGE)) ?? Response.error()))
  } else if (url.pathname.startsWith('/assets/') || url.pathname === '/theme-init.js' || url.pathname === '/favicon.svg') {
    e.respondWith(caches.match(e.request, { ignoreVary: true }).then((hit) => hit ?? fetch(e.request)))
  }
})
