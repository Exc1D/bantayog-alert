import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'

const PROJECT = 'retry-fcm-delivery-test'
const guarded = await guardInitTestEnvironment(
  { projectId: PROJECT, firestore: { host: 'localhost', port: 8081 } },
  'retry-fcm-delivery',
)
const run = it.runIf(guarded.available)
const db = adminTestDb(PROJECT)
const send = vi.hoisted(() => vi.fn())
vi.mock('../../../admin-init.js', () => ({
  get adminDb() {
    return db
  },
}))
vi.mock('../../ops/fcm-send.js', () => ({ sendFcmToResponder: send }))
import { keepRinging, retryFcmDelivery } from '../retry-fcm-delivery.js'

beforeEach(async () => {
  await guarded.env?.clearFirestore()
  send.mockReset().mockResolvedValue({ warnings: [] })
})
afterAll(async () => {
  await guarded.env?.cleanup()
})

async function queue(dispatch: Record<string, unknown>) {
  await db
    .collection('dispatches')
    .doc('d1')
    .set({
      ...{ status: 'pending', assignedTo: { uid: 'r1' } },
      incident: { reportType: 'flood', municipalityLabel: 'Daet', barangayId: 'Bagasbas' },
      ...dispatch,
    })
  await db
    .collection('fcm_retry_queue')
    .doc('q1')
    .set({
      ...{ dispatchId: 'd1', responderUid: 'r1', attemptCount: 0 },
      ...{ status: 'pending', nextAttemptAt: 1 },
    })
  await retryFcmDelivery()
  return (await db.collection('fcm_retry_queue').doc('q1').get()).data()?.status as unknown
}

describe('a second try to ring a responder', () => {
  run('says the same as the first: danger, what and where', async () => {
    expect(await queue({ lifeSafety: { trapped: true, injured: false } })).toBe('pending')
    expect(send).toHaveBeenCalledWith({
      uid: 'r1',
      title: 'Can you go? People are trapped',
      body: 'Flood in Bagasbas, Daet. Open the app to answer.',
      fil: {
        title: 'Makakapunta ka ba? May na-trap',
        body: 'Baha sa Bagasbas, Daet. Buksan ang app para sumagot.',
      },
      data: { kind: 'call', dispatchId: 'd1' },
    })
  })

  run('stays silent when the job was answered, called off or moved on', async () => {
    expect(await queue({ status: 'cancelled' })).toBeUndefined()
    expect(await queue({ status: 'accepted' })).toBeUndefined()
    expect(await queue({ assignedTo: { uid: 'r2' } })).toBeUndefined()
    expect(send).not.toHaveBeenCalled()
  })

  run(
    'rings until there is an answer: after 1, 2, 3, 5 and 10 minutes, then the office decides',
    async () => {
      await db
        .collection('dispatches')
        .doc('d1')
        .set({ status: 'pending', assignedTo: { uid: 'r1' } })
      const called = 1_800_000_000_000
      vi.useFakeTimers({ now: called, toFake: ['Date'] })
      const rangAt: number[] = []
      try {
        await keepRinging(db, { dispatchId: 'd1', responderUid: 'r1', at: called })
        for (let minute = 1; minute <= 12; minute += 1) {
          vi.setSystemTime(called + minute * 60_000)
          send.mockClear()
          await retryFcmDelivery()
          if (send.mock.calls.length > 0) rangAt.push(minute)
        }
      } finally {
        vi.useRealTimers()
      }
      expect(rangAt).toEqual([1, 2, 3, 5, 10])
      expect((await db.collection('fcm_retry_queue').get()).size).toBe(0)
    },
  )

  run('and the office sees when the phone cannot be rung any more', async () => {
    send.mockResolvedValue({ warnings: ['fcm_no_token'] })
    await queue({ fcmResult: 'sent' })
    expect((await db.collection('dispatches').doc('d1').get()).data()).toMatchObject({
      fcmResult: 'no_token',
    })
  })
})
