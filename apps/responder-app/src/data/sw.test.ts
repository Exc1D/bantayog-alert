/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

interface FakeEvent {
  data?: { json: () => object }
  notification?: { close: () => void; data: object }
  action?: string
  waitUntil: (work: Promise<unknown>) => void
}

/** Starts the real script, with just enough of a browser around it. */
function start() {
  const listeners = new Map<string, (event: FakeEvent) => void>()
  const showNotification = vi.fn<(title: string, options: object) => Promise<void>>()
  const openWindow = vi.fn()
  const caches = { open: () => Promise.resolve({ match: () => Promise.resolve(undefined) }) }
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    ...{ caches, console, URL, Response, encodeURIComponent },
    self: {
      addEventListener: (name: string, listener: (event: FakeEvent) => void) =>
        listeners.set(name, listener),
      clients: { matchAll: () => Promise.resolve([]), openWindow },
      registration: { showNotification },
    },
  })
  const send = async (name: string, event: Omit<FakeEvent, 'waitUntil'>) => {
    let work: Promise<unknown> = Promise.resolve()
    listeners.get(name)?.({
      ...event,
      waitUntil: (one) => {
        work = one
      },
    })
    await work
  }
  const push = (data: object) =>
    send('push', { data: { json: () => ({ notification: { title: 'Flood', body: '' }, data }) } })
  return { push, send, showNotification, openWindow }
}

it('rings for a warning beside the job, and opens the warnings', async () => {
  const { push, send, showNotification, openWindow } = start()
  await push({ kind: 'warning', alertId: 'a1' })
  expect(showNotification).toHaveBeenCalledWith(
    'Flood',
    expect.objectContaining({ tag: 'warning-a1', requireInteraction: true }),
  )
  await push({ kind: 'notice', alertId: 'a2' })
  expect(showNotification.mock.lastCall?.[1]).not.toHaveProperty('requireInteraction')
  const notification = { close: vi.fn(), data: { dispatchId: '', alertId: 'a1' } }
  await send('notificationclick', { notification, action: '' })
  expect(openWindow).toHaveBeenCalledWith('/alerts')
})

it('still opens the job for a call', async () => {
  const { push, send, showNotification, openWindow } = start()
  await push({ kind: 'call', dispatchId: 'd1' })
  expect(showNotification.mock.lastCall?.[1]).toMatchObject({ tag: 'job-d1' })
  await send('notificationclick', { notification: { close: vi.fn(), data: { dispatchId: 'd1' } } })
  expect(openWindow).toHaveBeenCalledWith('/dispatches/d1')
})
