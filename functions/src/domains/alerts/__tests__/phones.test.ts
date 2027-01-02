import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'

const messaging = vi.hoisted(() => ({
  subscribeToTopic: vi.fn(),
  unsubscribeFromTopic: vi.fn(),
  send: vi.fn(),
}))
vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => messaging }))
vi.mock('../../../admin-init.js', () => ({ adminDb: {} }))

import { phonesReadyCore } from '../phones-ready.js'
import { phonesOf } from '../phones.js'
import { keepTryingFor, ring } from '../ring.js'
import { subscribeToAlertsCore } from '../subscribe-to-alerts.js'
import { unsubscribeFromAlertsCore } from '../unsubscribe-to-alerts.js'

const db = adminTestDb('phones-test')
const now = Timestamp.now()
type Deps = Parameters<typeof subscribeToAlertsCore>[1]
const on = (uid: string, token: string, isGuest = true, more: Partial<Deps> = {}) =>
  subscribeToAlertsCore(db, {
    ...{ token, townId: 'daet', language: 'fil', actor: { uid, isGuest }, now },
    ...more,
  })
const off = (uid: string, token: string) =>
  unsubscribeFromAlertsCore(db, { token, actor: { uid }, now })
const known = async (uid: string) => (await phonesOf(db, uid)).map(({ token }) => token)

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
    expect(await known('guest')).toEqual(['phone-1'])
    expect(messaging.subscribeToTopic).toHaveBeenCalledWith(['phone-1'], 'warnings-daet-fil')
  })

  it('is not said to ring when Firebase did not take it', async () => {
    const errors = [{ index: 0, error: { code: 'x', message: 'bad address' } }]
    messaging.subscribeToTopic.mockResolvedValue({ successCount: 0, failureCount: 1, errors })
    await expect(on('guest', 'phone-1')).rejects.toThrow('bad address')
    expect(await known('guest')).toEqual([])
  })

  it('keeps the newest phones of one person, each once', async () => {
    for (const [i, token] of ['a', 'b', 'c', 'd', 'e', 'a', 'f'].entries()) {
      await on('ana', token, false, { now: Timestamp.fromMillis(i) })
    }
    expect(await known('ana')).toEqual(['f', 'a', 'e', 'd', 'c'])
  })

  it('rings only for the town they live in now, and never twice', async () => {
    await on('ana', 'phone-1')
    await on('ana', 'phone-1', true, { townId: 'labo', language: 'en' })
    expect(messaging.subscribeToTopic).toHaveBeenLastCalledWith(['phone-1'], 'warnings-labo-en')
    expect(messaging.unsubscribeFromTopic).toHaveBeenCalledWith(['phone-1'], 'warnings-daet-fil')
    expect(await phonesOf(db, 'ana')).toEqual([{ token: 'phone-1', language: 'en' }])
  })

  it('leaves the old town at the next try, when Firebase did not answer', async () => {
    await on('ana', 'phone-1')
    messaging.unsubscribeFromTopic.mockRejectedValueOnce(new Error('offline'))
    await expect(on('ana', 'phone-1', true, { townId: 'labo' })).rejects.toThrow('offline')
    await on('ana', 'phone-1', true, { townId: 'labo' })
    expect(messaging.unsubscribeFromTopic).toHaveBeenCalledTimes(2)
  })

  it('rings for every town while nobody knows where they live', async () => {
    await on('ana', 'phone-1', true, { townId: undefined })
    expect(messaging.subscribeToTopic).toHaveBeenCalledWith(['phone-1'], 'warnings-any-fil')
  })

  it('tells the office how many phones ring', async () => {
    await on('ana', 'a')
    await on('ben', 'b', true, { townId: undefined, language: 'en' })
    await on('cat', 'c', true, { townId: 'labo' })
    const words = () => ({ title: '', body: '' })
    const data = { alertId: 'a1', hazardType: 'flood' }
    expect(await ring(db, { townIds: ['daet'], words, data })).toEqual({
      rang: true,
      phones: 2,
    })
    expect(await ring(db, { townIds: [], words, data })).toEqual({ rang: true, phones: 3 })
    messaging.send.mockRejectedValueOnce(new Error('offline'))
    expect(await ring(db, { townIds: ['daet'], words, data })).toMatchObject({ rang: false })
  })

  it('is counted for the office before a storm, each office for its own towns', async () => {
    await on('ana', 'a')
    await on('ben', 'b', true, { language: 'en' })
    await on('cat', 'c', true, { townId: undefined })
    const ask = (claims: object) => phonesReadyCore(db, { actor: { uid: 'x', claims } })
    expect(await ask({ role: 'municipal_admin', municipalityId: 'daet' })).toEqual({
      ...{ towns: { daet: 2 }, anywhere: 1 },
    })
    const all = await ask({ role: 'provincial_superadmin' })
    expect(Object.keys(all.towns)).toHaveLength(12)
    expect(all.towns).toMatchObject({ daet: 2, labo: 0 })
  })

  it('still rings for what a guest sent before they signed in', async () => {
    await on('guest', 'phone-1')
    await on('ana', 'phone-1', false)
    expect(await known('guest')).toEqual(['phone-1'])
    expect(await known('ana')).toEqual(['phone-1'])
  })

  it('never rings for somebody who has left this phone', async () => {
    await on('ana', 'phone-1', false)
    await on('ben', 'phone-1', false)
    expect(await known('ana')).toEqual([])
    await on('next-guest', 'phone-1')
    expect(await known('ben')).toEqual([])
  })

  it('is silent again when its owner says so, and nobody else can do that', async () => {
    await on('guest', 'phone-1')
    await expect(off('other', 'phone-1')).rejects.toMatchObject({ code: 'permission-denied' })
    await off('guest', 'phone-1')
    expect(messaging.unsubscribeFromTopic).toHaveBeenCalledWith(['phone-1'], 'warnings-daet-fil')
    expect(await known('guest')).toEqual([])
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
