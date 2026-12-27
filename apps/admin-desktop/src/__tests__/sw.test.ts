import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { beforeEach, expect, it, vi } from 'vitest'

const ORIGIN = 'https://admin.test'
const SOURCE = readFileSync('public/sw.js', 'utf8')
/** The worker waits for seconds. Here a second takes 10 ms. */
const FASTER = 100

interface FakeEvent {
  request?: { url: string; method: string; mode: string }
  waitUntil: (work: Promise<unknown>) => void
  respondWith: (answer: Promise<Response>) => void
}

const pathOf = (key: string | { url: string }) =>
  new URL(typeof key === 'string' ? key : key.url, ORIGIN).pathname

const saved = new Map<string, Response>()
const cache = {
  match: (key: string | { url: string }) => Promise.resolve(saved.get(pathOf(key))?.clone()),
  put: (key: string | { url: string }, answer: Response) => {
    saved.set(pathOf(key), answer)
    return Promise.resolve()
  },
  keys: () => Promise.resolve([...saved.keys()].map((path) => ({ url: ORIGIN + path }))),
  delete: (key: string | { url: string }) => Promise.resolve(saved.delete(pathOf(key))),
}

/** What the server holds now. A path it does not know gets the page, as hosting does. */
let files: Record<string, string>
let line: 'up' | 'down'
/** Paths that start to arrive and then go silent, or never answer at all. */
let stuck: string[]
let status: number

const network = vi.fn((key: string | { url: string }, { signal }: RequestInit = {}) => {
  const path = pathOf(key)
  if (line === 'down') return Promise.reject(new TypeError('Failed to fetch'))
  const file = files[path]
  const type = file && path !== '/' ? 'text/javascript' : 'text/html'
  const body = new ReadableStream<Uint8Array>({
    start(out) {
      const bytes = new TextEncoder().encode(file ?? files['/'])
      if (!stuck.includes(path)) {
        out.enqueue(bytes)
        out.close()
        return
      }
      out.enqueue(bytes.slice(0, 2))
      signal?.addEventListener('abort', () => {
        out.error(new DOMException('Aborted', 'AbortError'))
      })
    },
  })
  return Promise.resolve(new Response(body, { status, headers: { 'content-type': type } }))
})

const page = (version: string) =>
  `<link href="/assets/look-${version}.css"><script src="/assets/app-${version}.js"></script>`
const release = (version: string) => ({
  '/': page(version),
  [`/assets/app-${version}.js`]: `app ${version}`,
  [`/assets/look-${version}.css`]: `look ${version}`,
})

const listeners = new Map<string, (event: FakeEvent) => void>()
let background: Promise<unknown>[]

/** What the browser gets, as soon as it gets it. The worker may still be busy. */
async function fire(name: string, request?: FakeEvent['request']) {
  let answer: Promise<Response> | undefined
  listeners.get(name)?.({
    ...(request && { request }),
    waitUntil: (promise) => background.push(promise),
    respondWith: (promise) => {
      answer = promise
    },
  })
  return answer && (await (await answer).text())
}
const open = (path: string) =>
  fire('fetch', { url: ORIGIN + path, method: 'GET', mode: 'navigate' })
const load = (path: string) => fire('fetch', { url: ORIGIN + path, method: 'GET', mode: 'cors' })
const settled = () => Promise.all(background)

beforeEach(async () => {
  saved.clear()
  listeners.clear()
  network.mockClear()
  background = []
  files = release('1')
  line = 'up'
  stuck = []
  status = 200
  runInNewContext(SOURCE, {
    self: {
      location: { origin: ORIGIN },
      addEventListener: (name: string, listener: (event: FakeEvent) => void) =>
        listeners.set(name, listener),
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
    },
    caches: { open: () => Promise.resolve(cache) },
    fetch: network,
    URL,
    Response,
    Headers,
    Blob,
    AbortController,
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms / FASTER),
    clearTimeout,
    console: { warn: () => undefined },
  })
  await fire('install')
  await settled()
})

it('opens any page of the app without a line', async () => {
  line = 'down'
  expect(await open('/incidents/abc')).toBe(page('1'))
  expect(await load('/assets/app-1.js')).toBe('app 1')
})

it('opens the saved page when the line is dead but nobody says so', async () => {
  stuck = ['/']
  expect(await open('/incidents')).toBe(page('1'))
})

it('gives the newest version whenever the server answers, and saves that one', async () => {
  files = release('2')
  expect(await open('/incidents')).toBe(page('2'))
  // Its files are here before the page is, so it can never stay blank.
  line = 'down'
  expect(await load('/assets/app-2.js')).toBe('app 2')
  await settled()
  expect(await open('/incidents')).toBe(page('2'))
})

it('keeps the files of the version before, for a page that is still opening', async () => {
  files = release('2')
  await open('/incidents')
  await settled()
  expect(await load('/assets/app-1.js')).toBe('app 1')
  files = release('3')
  await open('/incidents')
  await settled()
  expect(await load('/assets/app-2.js')).toBe('app 2')
  expect(saved.has('/assets/app-1.js')).toBe(false)
})

it('never takes the word of the browser for which version is the newest', async () => {
  await open('/incidents')
  await settled()
  const asked = network.mock.calls.filter(([key]) => pathOf(key) === '/')
  expect(asked.length).toBeGreaterThan(1)
  for (const [, init] of asked) expect(init?.cache).toBe('no-cache')
})

it('opens the complete old version while the new one is stuck', async () => {
  files = release('2')
  stuck = ['/assets/app-2.js']
  expect(await open('/incidents')).toBe(page('1'))
  expect(await load('/assets/app-1.js')).toBe('app 1')
})

it('never waits for a download that an earlier page left hanging', async () => {
  files = release('2')
  stuck = ['/assets/app-2.js']
  const first = open('/incidents')
  await first
  stuck = []
  expect(await open('/incidents')).toBe(page('2'))
})

it('gives up on a download that went silent', async () => {
  files = release('2')
  stuck = ['/assets/app-2.js']
  await open('/incidents')
  await settled()
  expect(await open('/incidents')).toBe(page('1'))
})

it('keeps the old complete version when the new one does not come in whole', async () => {
  files = { '/': page('2'), '/assets/app-2.js': 'app 2' }
  expect(await open('/incidents')).toBe(page('1'))
  await settled()
  line = 'down'
  expect(await open('/incidents')).toBe(page('1'))
  expect(await load('/assets/app-1.js')).toBe('app 1')
})

it('opens the saved version when the server itself is in trouble', async () => {
  status = 503
  expect(await open('/incidents')).toBe(page('1'))
})

it('shows what the server says when nothing is saved', async () => {
  saved.clear()
  files = release('2')
  stuck = ['/assets/app-2.js']
  expect(await open('/incidents')).toBe(page('2'))
})

it('leaves reports, and sign-in pages, alone', async () => {
  expect(await load('/reports')).toBeUndefined()
  expect(await open('/__/auth/handler')).toBeUndefined()
  const elsewhere = { url: 'https://firestore.test/reports', method: 'GET', mode: 'cors' }
  expect(await fire('fetch', elsewhere)).toBeUndefined()
})

it('shows nothing late because another server is silent', () => {
  // The browser draws nothing until every stylesheet and script of the page is here.
  const elsewhere = /<(link|script)[^>]*(href|src)="(https?:)?\/\/[^>]*>/g
  expect(readFileSync('index.html', 'utf8').match(elsewhere)).toBeNull()
})

it('names its letters in the page, so they are saved with the rest', () => {
  expect(readFileSync('index.html', 'utf8')).toMatch(/rel="preload"[^>]*inter-latin\.woff2/)
})
