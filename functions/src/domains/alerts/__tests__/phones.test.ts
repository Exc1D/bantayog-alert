import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'

const messaging = vi.hoisted(() => ({
  subscribeToTopic: vi.fn(),
  unsubscribeFromTopic: vi.fn(),
}))
vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => messaging }))
vi.mock('../../../admin-init.js', () => ({ adminDb: {} }))

import { keepTryingFor } from '../callables.js'
import { phonesOf } from '../phones.js'
import { subscribeToAlertsCore } from '../subscribe-to-alerts.js'
import { unsubscribeFromAlertsCore } from '../unsubscribe-to-alerts.js'

const db = adminTestDb('phones-test')
const now = Timestamp.now()
const on = (uid: string, token: string, isGuest = true) =>
  subscribeToAlertsCore(db, { token, actor: { uid, isGuest }, now })
const off = (uid: string, token: string) =>
  unsubscribeFromAlertsCore(db, { token, actor: { uid }, now })

beforeEach(async () => {
  const fine = { successCount: 1, failureCount: 0, errors: [] }
  messaging.subscribeToTopic.mockReset().mockResolvedValue(fine)
  messaging.unsubscribeFromTopic.mockReset().mockResolvedValue(fine)
  await Promise.all(
    ['phones', 'rate_limits'].map((name) => db.recursiveDelete(db.collection(name))),
  )
})

describe('a phone that rings', () => {
  it('needs no account, and rings for warnings too', async () => {
    await on('guest', 'phone-1')
    expect(await phonesOf(db, 'guest')).toEqual(['phone-1'])
    expect(messaging.subscribeToTopic).toHaveBeenCalledWith(['phone-1'], 'alerts')
  })

  it('is not said to ring when Firebase did not take it', async () => {
    const errors = [{ index: 0, error: { code: 'x', message: 'bad address' } }]
    messaging.subscribeToTopic.mockResolvedValue({ successCount: 0, failureCount: 1, errors })
    await expect(on('guest', 'phone-1')).rejects.toThrow('bad address')
    expect(await phonesOf(db, 'guest')).toEqual([])
  })

  it('keeps the newest phones of one person, each once', async () => {
    for (const token of ['a', 'b', 'c', 'a', 'd']) await on('ana', token, false)
    expect(await phonesOf(db, 'ana')).toEqual(['c', 'a', 'd'])
  })

  it('still rings for what a guest sent before they signed in', async () => {
    await on('guest', 'phone-1')
    await on('ana', 'phone-1', false)
    expect(await phonesOf(db, 'guest')).toEqual(['phone-1'])
    expect(await phonesOf(db, 'ana')).toEqual(['phone-1'])
  })

  it('never rings for somebody who has left this phone', async () => {
    await on('ana', 'phone-1', false)
    await on('ben', 'phone-1', false)
    expect(await phonesOf(db, 'ana')).toEqual([])
    await on('next-guest', 'phone-1')
    expect(await phonesOf(db, 'ben')).toEqual([])
  })

  it('is silent again when its owner says so, and nobody else can do that', async () => {
    await on('guest', 'phone-1')
    await expect(off('other', 'phone-1')).rejects.toMatchObject({ code: 'permission-denied' })
    await off('guest', 'phone-1')
    expect(messaging.unsubscribeFromTopic).toHaveBeenCalledWith(['phone-1'], 'alerts')
    expect(await phonesOf(db, 'guest')).toEqual([])
  })

  it('cannot be added again and again', async () => {
    for (let i = 0; i < 20; i += 1) await on('guest', 'phone-1')
    await expect(on('guest', 'phone-1')).rejects.toMatchObject({ code: 'resource-exhausted' })
  })
})

it('a warning is not delivered after it is over', () => {
  const at = now.toMillis()
  expect(keepTryingFor(at + 3_600_000, at)).toBe(3600)
  expect(keepTryingFor(at + 9 * 86_400_000, at)).toBe(86_400)
  expect(keepTryingFor(at - 1, at)).toBe(60)
  expect(keepTryingFor(null, at)).toBe(43_200)
})
