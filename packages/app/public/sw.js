// Vereino's service worker (D-045, E31-S01 #873): the installed app shows an offline page instead of the browser's
// error. It keeps exactly one response, the offline page (`/offline`), which names no person and no club. Every
// navigation goes to the network first and is never stored; API calls, assets and every other request are not handled
// here at all, so the browser loads them as without a service worker.
// Navigation preload (#906): where the browser supports it, a navigation's network request starts while the worker
// boots, and the worker answers with that preloaded response. It is used once and never stored, like any navigation.
const OFFLINE_CACHE_PREFIX = 'vereino-offline-'
const OFFLINE_CACHE = `${OFFLINE_CACHE_PREFIX}v1`
const OFFLINE_URL = '/offline'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload', credentials: 'omit' })))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(OFFLINE_CACHE_PREFIX) && key !== OFFLINE_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => (self.registration.navigationPreload ? self.registration.navigationPreload.enable() : undefined))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.mode !== 'navigate' || request.method !== 'GET') return
  event.respondWith(
    Promise.resolve(event.preloadResponse)
      .then((preloaded) => preloaded ?? fetch(request))
      .catch(() =>
        caches.match(OFFLINE_URL, { cacheName: OFFLINE_CACHE }).then((offline) => offline ?? Response.error()),
      ),
  )
})

// Push (web push spec D-053, REQ-WP07, Q-WP02 item 1; #1123). The payload `{ v, id, category, title, body, url, tag,
// urgent }` is end-to-end encrypted and its text comes only from the server's fixed templates; a missing or malformed
// payload shows the generic notice. A tap focuses an open window of this origin or opens the push's own path (never
// another origin) and reports the tap when a session exists. A subscription the browser replaced is sent again; without
// a session the next app start registers it.
const GENERIC_PUSH = { title: 'Vereino', body: 'Masz nowe powiadomienie w Vereino' }

function pushData(event) {
  try {
    const data = event.data ? event.data.json() : null
    if (data && data.v === 1 && typeof data.title === 'string' && typeof data.body === 'string') return data
  } catch {
    // Not JSON: the generic notice.
  }
  return null
}

function samePath(url) {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') && !url.includes('\\') ? url : '/club'
}

self.addEventListener('push', (event) => {
  const data = pushData(event)
  const title = data ? data.title : GENERIC_PUSH.title
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data ? data.body : GENERIC_PUSH.body,
      tag: data && typeof data.tag === 'string' ? data.tag : 'vereino',
      renotify: false,
      icon: '/app-icon/192',
      data: { id: data && typeof data.id === 'string' ? data.id : null, url: samePath(data && data.url) },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data || {}
  const target = new URL(samePath(data.url), self.location.origin).href
  const report = data.id
    ? fetch('/api/web_push/clicks', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deliveryId: data.id }),
      }).catch(() => undefined)
    : Promise.resolve()
  event.waitUntil(
    Promise.all([
      report,
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
        const open = windows.find((client) => new URL(client.url).origin === self.location.origin)
        // navigate() rejects for a window this worker does not control (includeUncontrolled returns those): open a
        // new window instead, so a tap always shows the page (#1136).
        if (open) {
          return open
            .navigate(target)
            .then((client) => (client || open).focus())
            .catch(() => self.clients.openWindow(target))
        }
        return self.clients.openWindow(target)
      }),
    ]),
  )
})

self.addEventListener('pushsubscriptionchange', (event) => {
  const options = event.oldSubscription ? event.oldSubscription.options : null
  if (!options || !options.applicationServerKey) return
  event.waitUntil(
    self.registration.pushManager
      .subscribe({ userVisibleOnly: true, applicationServerKey: options.applicationServerKey })
      .then((subscription) =>
        fetch('/api/web_push/subscriptions', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(subscription.toJSON()),
        }),
      )
      .catch(() => undefined),
  )
})
