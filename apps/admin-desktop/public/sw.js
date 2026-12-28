// fallow-ignore-file security-sink
// Keeps the app's own files on this device, so a refresh without a line still
// opens the app, which then says "We cannot reach the server. Use radio or phone."
// No report, name or number is ever saved here.
//
// A version is opened only when all its files are here, so a page can never stay
// blank. The server is always asked first, so everyone gets a new version at once.
const PAGE = '/'
/** How long the newest version may take before the saved one opens. */
const PATIENCE_MS = 5_000
/** A line that brings nothing for this long is dead, even if nothing says so. */
const SILENCE_MS = 10_000

const files = () => caches.open('bantayog_admin')

/** Everything at once, or an error. Never waits forever. */
async function download(path, options) {
  const stop = new AbortController()
  let timer
  const heard = () => {
    clearTimeout(timer)
    timer = setTimeout(() => stop.abort(), SILENCE_MS)
  }
  heard()
  try {
    const answer = await fetch(path, { ...options, signal: stop.signal })
    if (!answer.ok) throw new Error(`[SW] ${path} answered ${answer.status}`)
    const parts = []
    const reader = answer.body.getReader()
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      heard()
      parts.push(part.value)
    }
    // It is unpacked by now.
    const headers = new Headers(answer.headers)
    headers.delete('content-encoding')
    headers.delete('content-length')
    return new Response(new Blob(parts), { headers })
  } finally {
    clearTimeout(timer)
  }
}

async function saveFile(cache, path) {
  if (await cache.match(path)) return
  const file = await download(path)
  // Hosting answers an address it does not know with the page itself and a 200.
  if (String(file.headers.get('content-type')).includes('text/html')) {
    throw new Error(`[SW] ${path} is not on the server`)
  }
  await cache.put(path, file).catch((err) => {
    // A full disk must not stop the app from opening.
    console.warn(`[SW] could not save ${path}`, err)
  })
}

const filesOf = async (page) =>
  [...(await page.clone().text()).matchAll(/"(\/assets\/[^"]+)"/g)].map(([, path]) => path)

/** Makes this the saved version, and forgets the ones before the last. */
async function keep(cache, page, needed) {
  // A page that opened just now may still be asking for the files of the version before.
  const before = await cache.match(PAGE)
  const kept = [PAGE, ...needed, ...(before ? await filesOf(before) : [])]
  await cache.put(PAGE, page.clone())
  const old = (await cache.keys())
    .map(({ url }) => new URL(url).pathname)
    .filter((path) => !kept.includes(path))
  await Promise.all(old.map((path) => cache.delete(path)))
}

let newestAsk = 0

/** The newest page, once all its files are here. */
async function newestPage(asked) {
  const ask = ++newestAsk
  const page = await asked
  const needed = await filesOf(page)
  // Some other page, such as the sign-in page of a public Wi-Fi.
  if (needed.length === 0) return page
  const cache = await files()
  await Promise.all(needed.map((path) => saveFile(cache, path)))
  const saved = await Promise.all(needed.map((path) => cache.match(path)))
  // An older answer that comes in late must not replace a newer one.
  if (ask !== newestAsk || !saved.every(Boolean)) return page
  await keep(cache, page, needed)
  return page
}

// Every address of the app is the same page. The browser's own copy of it can be
// an hour old, so it is never trusted.
const askPage = () => download(PAGE, { cache: 'no-cache' })

async function openPage(asked, newest) {
  const saved = await (await files()).match(PAGE)
  if (!saved) return (await asked).clone()
  const patience = new Promise((resolve) => {
    setTimeout(() => resolve(saved), PATIENCE_MS)
  })
  return Promise.race([newest.catch(() => saved), patience])
}

self.addEventListener('install', (event) => {
  event.waitUntil(newestPage(askPage()).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

// /__/ is Firebase's own sign-in pages.
const isOurs = ({ method }, { origin, pathname }) =>
  origin === self.location.origin && method === 'GET' && !pathname.startsWith('/__/')

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  const { pathname } = url
  if (!isOurs(request, url)) return
  if (pathname.startsWith('/assets/')) {
    event.respondWith(
      files()
        .then((cache) => cache.match(pathname))
        .then((saved) => saved ?? fetch(request)),
    )
  } else if (request.mode === 'navigate') {
    const asked = askPage()
    const newest = newestPage(asked)
    event.respondWith(openPage(asked, newest))
    event.waitUntil(
      newest.catch((err) => {
        console.warn('[SW] the newest version did not come in whole', err)
      }),
    )
  }
})
