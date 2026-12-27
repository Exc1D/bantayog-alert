import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { beforeEach, expect, it, vi } from 'vitest'

const ORIGIN = 'https://admin.test'
const SOURCE = readFileSync('public/sw.js', 'utf8')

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
let line: 'up' | 'down' | 'silent'
const network = vi.fn((key: string | { url: string }) => {
  if (line === 'down') return Promise.reject(new TypeError('Failed to fetch'))
  if (line === 'silent') {
    return new Promise<Response>((_, fail) => {
      setTimeout(() => {
        fail(new TypeError('Failed to fetch'))
      }, 100)
    })
  }
  const file = files[pathOf(key)]
  return Promise.resolve(
    new Response(file ?? files['/'], {
      headers: { 'content-type': file && pathOf(key) !== '/' ? 'text/javascript' : 'text/html' },
    }),
  )
})

const page = (version: string) =>
  `<link href="/assets/look-${version}.css"><script src="/assets/app-${version}.js"></script>`
const release = (version: string) => ({
  '/': page(version),
  [`/assets/app-${version}.js`]: `app ${version}`,
  [`/assets/look-${version}.css`]: `look ${version}`,
})

const listeners = new Map<string, (event: FakeEvent) => void>()

async function fire(name: string, request?: FakeEvent['request']) {
  const work: Promise<unknown>[] = []
  let answer: Promise<Response> | undefined
  listeners.get(name)?.({
    ...(request && { request }),
    waitUntil: (promise) => work.push(promise),
    respondWith: (promise) => {
      answer = promise
    },
  })
  const text = answer && (await (await answer).text())
  await Promise.all(work)
  return text
}
const open = (path: string) =>
  fire('fetch', { url: ORIGIN + path, method: 'GET', mode: 'navigate' })
const load = (path: string) => fire('fetch', { url: ORIGIN + path, method: 'GET', mode: 'cors' })

beforeEach(async () => {
  saved.clear()
  listeners.clear()
  network.mockClear()
  files = release('1')
  line = 'up'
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
    // The worker's patience runs out long before the browser's.
    setTimeout: (run: () => void) => setTimeout(run, 10),
    console: { warn: () => undefined },
  })
  await fire('install')
})

it('opens any page of the app without a line', async () => {
  line = 'down'
  expect(await open('/incidents/abc')).toBe(page('1'))
  expect(await load('/assets/app-1.js')).toBe('app 1')
})

it('opens the saved page when the line is dead but nobody says so', async () => {
  line = 'silent'
  expect(await open('/incidents')).toBe(page('1'))
})

it('gives the newest version whenever the server answers, and saves that one', async () => {
  files = release('2')
  expect(await open('/incidents')).toBe(page('2'))
  line = 'down'
  expect(await open('/incidents')).toBe(page('2'))
  expect(await load('/assets/app-2.js')).toBe('app 2')
  expect(saved.has('/assets/app-1.js')).toBe(false)
})

it('keeps the old complete version when the new one does not come in whole', async () => {
  files = { '/': page('2'), '/assets/app-2.js': 'app 2' }
  await open('/incidents')
  line = 'down'
  expect(await open('/incidents')).toBe(page('1'))
  expect(await load('/assets/app-1.js')).toBe('app 1')
})

it('leaves reports, and sign-in pages, alone', async () => {
  expect(await load('/reports')).toBeUndefined()
  expect(await open('/__/auth/handler')).toBeUndefined()
  const elsewhere = { url: 'https://firestore.test/reports', method: 'GET', mode: 'cors' }
  expect(await fire('fetch', elsewhere)).toBeUndefined()
})
