// fallow-ignore-file security-sink
// Keeps the app's own files on this device, so a refresh without a line still
// opens the app, which then says "We cannot reach the server. Use radio or phone."
// No report, name or number is ever saved here.
//
// The server is always asked first, so everyone gets a new version at once.
const PAGE = '/'
/** A dead line often stays silent instead of failing. */
const PATIENCE_MS = 5_000

const files = () => caches.open('bantayog_admin')

// Hosting answers an address it does not know with the page itself and a 200.
const isPage = (answer) => String(answer.headers.get('content-type')).includes('text/html')

async function download(path) {
  const answer = await fetch(path)
  if (!answer.ok || isPage(answer)) throw new Error(`[SW] ${path} is not on the server`)
  try {
    await (await files()).put(path, answer.clone())
  } catch (err) {
    // A full disk must not stop the app from opening.
    console.warn(`[SW] could not save ${path}`, err)
  }
  return answer
}

// The page asks for its files while they are being saved. Each is fetched once.
const coming = new Map()

async function asset(path) {
  const saved = await (await files()).match(path)
  if (saved) return saved
  if (!coming.has(path)) {
    coming.set(
      path,
      download(path).finally(() => coming.delete(path)),
    )
  }
  return (await coming.get(path)).clone()
}

/** The page goes in last: a page without all its files is worse than the old one. */
async function savePage(answer) {
  const page = answer.clone()
  const needed = [...(await answer.text()).matchAll(/"(\/assets\/[^"]+)"/g)].map(([, path]) => path)
  // Some other page, such as the sign-in page of a public Wi-Fi.
  if (needed.length === 0) return
  await Promise.all(needed.map(asset))
  const cache = await files()
  const saved = await Promise.all(needed.map((path) => cache.match(path)))
  if (!saved.every(Boolean)) return
  await cache.put(PAGE, page)
  const old = (await cache.keys())
    .map(({ url }) => new URL(url).pathname)
    .filter((path) => path !== PAGE && !needed.includes(path))
  await Promise.all(old.map((path) => cache.delete(path)))
}

async function openPage(fromServer) {
  const saved = await (await files()).match(PAGE)
  if (!saved) return fromServer
  const silence = new Promise((resolve) => {
    setTimeout(() => resolve(saved.clone()), PATIENCE_MS)
  })
  const answer = fromServer.then(
    (page) => (page.status >= 500 ? saved.clone() : page),
    () => saved.clone(),
  )
  return Promise.race([answer, silence])
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await savePage(await fetch(PAGE, { cache: 'no-cache' }))
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  // /__/ is Firebase's own sign-in pages.
  if (origin !== self.location.origin || request.method !== 'GET' || pathname.startsWith('/__/')) {
    return
  }
  if (pathname.startsWith('/assets/')) {
    event.respondWith(asset(pathname))
  } else if (request.mode === 'navigate') {
    const fromServer = fetch(request)
    // Taken before the browser reads the answer, which can only be read once.
    const copy = fromServer.then((page) => page.clone())
    event.respondWith(openPage(fromServer))
    event.waitUntil(
      copy
        .then((page) => (page.ok && isPage(page) ? savePage(page) : undefined))
        .catch((err) => {
          console.warn('[SW] this version was not saved', err)
        }),
    )
  }
})
