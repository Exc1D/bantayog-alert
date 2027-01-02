import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ORIGIN = 'https://app.test'
const SOURCE = readFileSync('public/sw.js', 'utf8')

type Saved = Map<string, Response>
interface FakeEvent {
  data?: { json: () => object }
  request?: { url: string; method: string; mode: string; cache: string }
  waitUntil: (work: Promise<unknown>) => void
  respondWith: (answer: Promise<Response>) => void
}

/** Just enough of the browser's cache storage for the worker to run on. */
function fakeCaches(stores: Map<string, Saved>) {
  const path = (key: string | { url: string }) =>
    new URL(typeof key === 'string' ? key : key.url, ORIGIN).pathname
  const open = (name: string) => {
    const saved: Saved = stores.get(name) ?? new Map<string, Response>()
    stores.set(name, saved)
    return Promise.resolve({
      match: (key: string | { url: string }) => Promise.resolve(saved.get(path(key))?.clone()),
      put: (key: string | { url: string }, response: Response) => {
        saved.set(path(key), response)
        return Promise.resolve()
      },
    })
  }
  return {
    open,
    keys: () => Promise.resolve([...stores.keys()]),
    delete: (name: string) => Promise.resolve(stores.delete(name)),
    match: async (key: string | { url: string }) => {
      for (const name of stores.keys()) {
        const found = await (await open(name)).match(key)
        if (found) return found
      }
      return undefined
    },
  }
}

const file = (body: string, type = 'text/javascript') =>
  new Response(body, { headers: { 'content-type': type } })

describe('the service worker', () => {
  const stores = new Map<string, Saved>()
  const showNotification = vi.fn<(title: string, options: object) => Promise<void>>()
  const network = vi.fn<(request: string | { url: string }) => Promise<Response>>()

  /** Starts the worker of one release, as the build writes it. */
  function release(version: string, files: string[]) {
    const listeners = new Map<string, (event: FakeEvent) => void>()
    const self = {
      location: { origin: ORIGIN },
      addEventListener: (name: string, listener: (event: FakeEvent) => void) =>
        listeners.set(name, listener),
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
      registration: { showNotification },
    }
    const source = SOURCE.replace("'dev'", `'${version}'`).replace(
      'BUILD_FILES = []',
      `BUILD_FILES = ${JSON.stringify(files)}`,
    )
    runInNewContext(source, {
      self,
      caches: fakeCaches(stores),
      fetch: network,
      URL,
      Request: class {
        url: string
        constructor(url: string) {
          this.url = new URL(url, ORIGIN).href
        }
      },
      console,
    })
    const lifecycle = async (name: string) => {
      const work: Promise<unknown>[] = []
      listeners.get(name)?.({
        waitUntil: (promise) => work.push(promise),
        respondWith: () => undefined,
      })
      await Promise.all(work)
    }
    return {
      /** What the phone shows when this arrives. */
      push: async (payload: object) => {
        showNotification.mockClear()
        const work: Promise<unknown>[] = []
        listeners.get('push')?.({
          data: { json: () => payload },
          waitUntil: (promise) => work.push(promise),
          respondWith: () => undefined,
        })
        await Promise.all(work)
        return showNotification.mock.calls[0]
      },
      install: () => lifecycle('install'),
      activate: () => lifecycle('activate'),
      /** The worker's answer, or undefined when it leaves the request alone. */
      ask: async (path: string, options: { mode?: string; cache?: string } = {}) => {
        let answer: Promise<Response> | undefined
        listeners.get('fetch')?.({
          request: {
            url: new URL(path, ORIGIN).href,
            method: 'GET',
            mode: options.mode ?? 'cors',
            cache: options.cache ?? 'default',
          },
          waitUntil: () => undefined,
          respondWith: (promise) => {
            answer = promise
          },
        })
        return answer && (await answer).text()
      },
    }
  }

  const goOffline = () => network.mockRejectedValue(new TypeError('Failed to fetch'))

  beforeEach(() => {
    stores.clear()
    network.mockReset()
    network.mockImplementation((request) => {
      const { pathname } = new URL(typeof request === 'string' ? request : request.url, ORIGIN)
      const type = pathname.endsWith('.html') ? 'text/html' : 'text/javascript'
      return Promise.resolve(file(`file ${pathname}`, type))
    })
  })

  it('opens any screen with no signal after a single visit', async () => {
    const worker = release('one', ['/index.html', '/assets/FeedTab-1.js'])
    await worker.install()
    await worker.activate()
    goOffline()

    expect(await worker.ask('/map', { mode: 'navigate' })).toBe('file /index.html')
    expect(await worker.ask('/assets/FeedTab-1.js')).toBe('file /assets/FeedTab-1.js')
  })

  it('keeps an open page of the last release working after an update', async () => {
    for (const version of ['one', 'two', 'three']) {
      const worker = release(version, ['/index.html', `/assets/FeedTab-${version}.js`])
      await worker.install()
      await worker.activate()
    }
    const worker = release('three', ['/index.html', '/assets/FeedTab-three.js'])
    goOffline()

    expect(await worker.ask('/assets/FeedTab-two.js')).toBe('file /assets/FeedTab-two.js')
    expect(stores.size).toBe(2)
  })

  it('does not take over when a file came back as the home page', async () => {
    // Hosting answers an unknown address with index.html and a 200.
    network.mockResolvedValue(file('<!doctype html>', 'text/html'))
    const worker = release('one', ['/index.html', '/assets/FeedTab-1.js'])

    await expect(worker.install()).rejects.toThrow('/assets/FeedTab-1.js')
    expect(stores.size).toBe(0)
  })

  it('shows each warning by itself, rings every time, and opens the warnings', async () => {
    const worker = release('one', ['/index.html'])
    const notification = { title: 'Flood warning: Daet', body: 'Go to a higher place.' }
    const flood = await worker.push({ notification, data: { alertId: 'a1' } })
    expect(flood).toEqual([
      'Flood warning: Daet',
      expect.objectContaining({
        ...{ body: 'Go to a higher place.', tag: 'warning-a1', renotify: true },
        data: expect.objectContaining({ url: `${ORIGIN}/alerts` }) as unknown,
      }),
    ])
    const storm = await worker.push({ notification, data: { alertId: 'a2' } })
    expect(storm?.[1]).toMatchObject({ tag: 'warning-a2' })
  })

  it('never answers the signal check or the sign-in pages itself', async () => {
    const worker = release('one', ['/index.html'])
    await worker.install()

    expect(await worker.ask('/__/firebase.json', { cache: 'no-store' })).toBeUndefined()
    expect(await worker.ask('/__/auth/handler', { mode: 'navigate' })).toBeUndefined()
  })
})
