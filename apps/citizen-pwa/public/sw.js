// fallow-ignore-file security-sink
// The whole app is saved on the phone at the first visit, so it opens, and every
// tab works, with no signal. `vite build` fills in these two lines (see
// saveAppOffline in vite.config.ts); in development nothing is saved.
const VERSION = 'dev'
const BUILD_FILES = []

const CACHE_PREFIX = 'bantayog_shell_'
const CACHE_NAME = CACHE_PREFIX + VERSION

async function download(path) {
  // Names under /assets/ change with their content, so the browser's own copy is
  // always right and costs no data. The others are checked with the server.
  const isHashed = path.startsWith('/assets/')
  const response = await fetch(new Request(path, { cache: isHashed ? 'default' : 'no-cache' }))
  // Hosting answers an address it does not know with index.html and a 200.
  const isHomePage = String(response.headers.get('content-type')).includes('text/html')
  if (!response.ok || isHomePage !== path.endsWith('.html')) {
    throw new Error(`[SW] could not save ${path}`)
  }
  return response
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // All or nothing: half an app is worse than the complete one saved before.
      const responses = await Promise.all(BUILD_FILES.map(download))
      const cache = await caches.open(CACHE_NAME)
      await Promise.all(BUILD_FILES.map((path, index) => cache.put(path, responses[index])))
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const older = (await caches.keys()).filter(
        (name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME,
      )
      // The release before this one stays: a page that is still open loads its
      // other tabs from it.
      await Promise.all(older.slice(0, -1).map((name) => caches.delete(name)))
      await self.clients.claim()
    })(),
  )
})

async function savedOrNetwork(request, path) {
  const current = await caches.open(CACHE_NAME)
  const saved = (await current.match(path)) ?? (await caches.match(path))
  return saved ?? fetch(request)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (BUILD_FILES.length === 0 || request.method !== 'GET' || origin !== self.location.origin) {
    return
  }
  // The signal check in useOnlineStatus must reach the network: a saved answer
  // would say "online" with no signal. /__/ is Firebase's own sign-in pages.
  if (request.cache === 'no-store' || pathname.startsWith('/__/')) return

  // Every screen is the same page. The saved one opens at once, even on a weak
  // signal; a new release is saved in the background and shows the next time.
  if (request.mode === 'navigate') {
    event.respondWith(savedOrNetwork(request, '/index.html'))
  } else if (pathname.startsWith('/assets/') || BUILD_FILES.includes(pathname)) {
    event.respondWith(savedOrNetwork(request, pathname))
  }
})

function asObject(value) {
  return value && typeof value === 'object' ? value : {}
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined
}

function parsePushPayload(event) {
  if (!event.data) return {}
  try {
    const parsed = event.data.json()
    return asObject(parsed)
  } catch (err) {
    console.warn('[SW] push payload parse failed:', err)
    return {}
  }
}

function notificationTargetUrl(data) {
  const rawTarget = nonEmptyString(data.url) ?? nonEmptyString(data.link)
  if (rawTarget) {
    try {
      const target = new URL(rawTarget, self.location.origin)
      if (target.origin === self.location.origin) return target.href
    } catch (err) {
      console.warn('[SW] notification target ignored:', err)
    }
  }

  const reportId = nonEmptyString(data.reportId)
  // A warning opens where all warnings are.
  const target = new URL(nonEmptyString(data.alertId) ? '/alerts' : '/', self.location.origin)
  if (reportId) target.searchParams.set('reportId', reportId)
  return target.href
}

function buildNotification(payload) {
  const notification = asObject(payload.notification)
  const data = asObject(payload.data)
  const title = nonEmptyString(notification.title) ?? nonEmptyString(data.title) ?? 'Bantayog Alert'
  const body =
    nonEmptyString(notification.body) ?? nonEmptyString(data.body) ?? 'Open Bantayog Alert.'
  const reportId = nonEmptyString(data.reportId)
  const alertId = nonEmptyString(data.alertId)

  return {
    title,
    options: {
      body,
      data: { ...data, url: notificationTargetUrl(data) },
      icon: nonEmptyString(notification.icon) ?? '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      // One line for each warning and each report, never one in place of another. News about
      // the same one takes its place, and still rings.
      tag: reportId ? `report-${reportId}` : alertId ? `warning-${alertId}` : 'bantayog-alert',
      renotify: true,
    },
  }
}

self.addEventListener('push', (event) => {
  const payload = parsePushPayload(event)
  const { title, options } = buildNotification(payload)
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = asObject(event.notification.data)
  const targetUrl = notificationTargetUrl(data)

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const existingClient = clients.find(
        (client) => new URL(client.url).origin === self.location.origin,
      )
      if (!existingClient) {
        return self.clients.openWindow(targetUrl)
      }

      if (typeof existingClient.navigate === 'function' && existingClient.url !== targetUrl) {
        const navigatedClient = await existingClient.navigate(targetUrl)
        if (navigatedClient) return navigatedClient.focus()
      }
      return existingClient.focus()
    }),
  )
})
