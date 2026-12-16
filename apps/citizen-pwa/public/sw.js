const CACHE_NAME = 'bantayog_shell_v2'
// fallow-ignore-file security-sink
// Precache the app shell so a cold offline navigation falls back to
// index.html instead of the browser's default offline page. Vite's hashed
// JS/CSS chunks are still cached opportunistically by the fetch handler.
//
// REQUIRED: core shell files — install fails if any of these can't be cached
// so the old worker stays active rather than serving a broken shell.
const REQUIRED_URLS = ['/', '/index.html']
// OPTIONAL: manifest + icons — best-effort; a transient 404 here should not
// block the entire install.
const OPTIONAL_URLS = ['/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        // Required URLs must all succeed; let any failure reject install.
        await cache.addAll(REQUIRED_URLS)
        // Optional URLs are best-effort; log and continue on individual failure.
        await Promise.allSettled(
          OPTIONAL_URLS.map((url) =>
            cache.add(url).catch((err) => {
              console.warn('[SW] optional precache failed for', url, err)
            }),
          ),
        )
      })
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter(
              (name) =>
                (name.startsWith('bantayog_shell_') || name.startsWith('bantayog-shell-')) &&
                name !== CACHE_NAME,
            )
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  // Only cache same-origin GET responses to prevent cache poisoning
  // from cross-origin or non-GET requests.
  // `cache: 'no-store'` requests (the connectivity probe in useOnlineStatus)
  // must reach the network. Answering them from cache while offline would
  // report "online" and send the app into retries that cannot succeed.
  if (event.request.cache === 'no-store') return

  const requestUrl = new URL(event.request.url)
  const isSameOrigin = requestUrl.origin === self.location.origin
  const isGet = event.request.method === 'GET'

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.status === 200 && isGet && isSameOrigin) {
          const clone = response.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone))
        }
        return response
      })
      .catch(async () => {
        // Navigation requests (SPA routes) fall back to the cached shell so
        // React Router can render the right view instead of the browser
        // showing its default offline page.
        if (event.request.mode === 'navigate') {
          const shell = await caches.match('/index.html')
          if (shell) return shell
        }
        if (isGet) {
          const cached = await caches.match(event.request)
          if (cached) return cached
        }
        throw new Error('not found')
      }),
  )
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
  const target = new URL('/', self.location.origin)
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

  return {
    title,
    options: {
      body,
      data: { ...data, url: notificationTargetUrl(data) },
      icon: nonEmptyString(notification.icon) ?? '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: reportId ? `report-${reportId}` : 'bantayog-alert',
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
