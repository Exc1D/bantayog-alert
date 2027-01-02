// fallow-ignore-file security-sink
// Two jobs. It rings the phone when the office calls, also after the browser put
// this script to sleep: it needs nothing from the app and nothing from any other
// site. And it keeps the app's own files on the phone, so the app opens without
// signal. Dispatches are not kept here.
//
// A version is opened only when all its files are here, so a page can never stay
// blank. The server is always asked first, so everyone gets a new version at once.
const PAGE = '/'
/** How long the newest version may take before the saved one opens. It is saved for next time. */
const PATIENCE_MS = 1_500
/** A line that brings nothing for this long is dead, even if nothing says so. */
const SILENCE_MS = 10_000

const files = () => caches.open('bantayog_responder')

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

// ---- Ringing ----

/** An answer given on the lock screen, for the app to pick up when it opens. */
const ANSWERS = 'bantayog_answers'

const LONG = [600, 200, 600, 200, 600, 600]
const RING = {
  // Like a phone that rings: it stays until someone answers.
  call: {
    vibrate: [...LONG, ...LONG, ...LONG],
    requireInteraction: true,
    actions: [
      { action: 'yes', title: "I'm going" },
      { action: 'open', title: 'Look first' },
    ],
  },
  news: { vibrate: LONG, requireInteraction: true },
  // One question. It is on the alert itself, and the answer is one tap in the app.
  ask: { vibrate: [400, 150, 400], requireInteraction: true },
  // To everybody at once. Whoever needs help, or is needed, must not sleep through it.
  roll_call: { vibrate: [...LONG, ...LONG], requireInteraction: true },
  // For their whole town. Water and fire come for them too.
  warning: { vibrate: [...LONG, ...LONG], requireInteraction: true },
  // A warning that is no emergency. Short: it can wait until they have a hand free.
  notice: { vibrate: [300] },
  called_off: { vibrate: [300, 150, 300], requireInteraction: true },
}

const BESIDE = ['news', 'ask', 'roll_call']

const UNREADABLE = {
  title: 'Tinatawag ka ng opisina. The office is calling',
  body: 'Buksan ang app. Open the app to see what it is.',
}
const ACTIONS_IN_FILIPINO = {
  call: [
    { action: 'yes', title: 'Pupunta ako' },
    { action: 'open', title: 'Tingnan muna' },
  ],
}

/** The app leaves its language here: this script cannot see what the page saved. */
async function readsFilipino() {
  const saved = await (await caches.open(ANSWERS)).match('/language')
  return (await saved?.text()) === 'fil'
}

/** What to show in place of the English. Whatever goes wrong here, it still rings. */
async function inFilipino({ fil, kind }) {
  try {
    if (!fil || !(await readsFilipino())) return {}
    return { ...JSON.parse(fil), actions: ACTIONS_IN_FILIPINO[kind] }
  } catch (err) {
    console.warn('[SW] this alert stays in English', err)
    return {}
  }
}

function read(event) {
  try {
    return event.data?.json() ?? {}
  } catch (err) {
    // Something came in, and silence is the one wrong answer.
    console.warn('[SW] could not read the message', err)
    return {}
  }
}

/**
 * "Called off" takes the place of the call itself. News and questions stand beside it,
 * and each road and each warning beside the others.
 */
function tagOf(kind, { dispatchId = '', road = '', alertId = '' }) {
  if (alertId) return `warning-${alertId}`
  const what = BESIDE.includes(kind) ? kind : 'job'
  return road ? `${what}-${dispatchId}-${road}` : `${what}-${dispatchId}`
}

async function ringPhone({ notification, data = {} }) {
  const { kind = 'call', dispatchId = '', alertId = '' } = data
  const { title, ...alert } = {
    ...(RING[kind] ?? RING.news),
    ...UNREADABLE,
    ...notification,
    ...(await inFilipino({ kind, ...data })),
  }
  await self.registration.showNotification(title, {
    ...alert,
    data: { dispatchId, alertId },
    icon: '/icons/icon-192.png',
    badge: '/icons/badge.png',
    tag: tagOf(kind, data),
    renotify: true,
  })
}

self.addEventListener('push', (event) => {
  event.waitUntil(ringPhone(read(event)))
})

async function saveYes(dispatchId) {
  const answers = await caches.open(ANSWERS)
  await answers.put('/answer', Response.json({ dispatchId, at: Date.now() }))
}

function pathOf({ dispatchId, alertId }) {
  if (alertId) return '/alerts'
  return dispatchId ? `/dispatches/${encodeURIComponent(dispatchId)}` : '/'
}

async function openApp(path) {
  const [app] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (!app) return self.clients.openWindow(path)
  app.postMessage({ type: 'open', path })
  return app.focus()
}

async function openAlert({ notification, action }) {
  const data = notification.data ?? {}
  if (action === 'yes') await saveYes(data.dispatchId ?? '')
  return openApp(pathOf(data))
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(openAlert(event))
})
