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
import { retryFcmDelivery } from '../retry-fcm-delivery.js'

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
    expect(await queue({ lifeSafety: { trapped: true, injured: false } })).toBe('success')
    expect(send).toHaveBeenCalledWith({
      uid: 'r1',
      title: 'Can you go? People are trapped',
      body: 'Flood in Bagasbas, Daet. Open the app to answer.',
      data: { kind: 'call', dispatchId: 'd1' },
    })
  })

  run('stays silent when the job was answered, called off or moved on', async () => {
    expect(await queue({ status: 'cancelled' })).toBe('not_needed')
    expect(await queue({ status: 'accepted' })).toBe('not_needed')
    expect(await queue({ assignedTo: { uid: 'r2' } })).toBe('not_needed')
    expect(send).not.toHaveBeenCalled()
  })
})
