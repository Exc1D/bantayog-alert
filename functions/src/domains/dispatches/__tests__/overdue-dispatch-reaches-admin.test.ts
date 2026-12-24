/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
// Runs the real functions end to end, because every link here once passed its
// own tests on hand-written documents that the app never actually produced.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import {
  seedActiveAccount,
  seedReportAtStatus,
  seedResponderShift,
  staffClaims,
} from '../../../__tests__/helpers/seed-factories.js'

const state = vi.hoisted((): { db: unknown } => ({ db: null }))
const mocks = vi.hoisted(() => ({
  adminAuth: {
    getUserByPhoneNumber: vi.fn(),
    createUser: vi.fn(),
    setCustomUserClaims: vi.fn(),
    deleteUser: vi.fn(),
  },
}))
vi.mock('../../../admin-init.js', () => ({
  get adminDb() {
    return state.db
  },
  adminAuth: mocks.adminAuth,
}))
vi.mock('../../ops/fcm-send.js', () => ({
  sendFcmToResponder: vi.fn(() => Promise.resolve({ warnings: [] })),
  sendFcmToCitizen: vi.fn(() => Promise.resolve({ warnings: [] })),
}))

import { createResponderCore } from '../../users/create-responder.js'
import { dispatchResponderCore } from '../dispatch-responder.js'
import { escalateDispatchCore } from '../escalate-dispatch.js'
import { monitorDispatchDeadlinesCore } from '../monitor-dispatch-deadlines.js'

const { env, available } = await guardInitTestEnvironment(
  {
    projectId: 'overdue-dispatch-test',
    firestore: { host: 'localhost', port: 8081 },
    database: { host: 'localhost', port: 9000 },
  },
  'overdue-dispatch-reaches-admin',
)

const HOUR_MS = 60 * 60 * 1000
const start = 1713350400000
const at = (ms: number) => Timestamp.fromMillis(ms)
const config = {
  autoEscalationEnabled: true,
  maxDispatchesPerRun: 50,
  maxEscalationsPerRun: 50,
  enableCircuitBreaker: true,
  circuitBreakerThreshold: 100,
  circuitBreakerErrorThreshold: 10,
  updatedAt: 0,
  updatedBy: 'system',
}
const admin = {
  uid: 'admin-1',
  claims: staffClaims({ role: 'municipal_admin', municipalityId: 'daet' }),
}

async function createResponder(db: any, uid: string, phone: string) {
  mocks.adminAuth.createUser.mockResolvedValueOnce({ uid })
  await createResponderCore(db, {
    displayName: `Responder ${uid}`,
    phone,
    agencyId: 'bfp-daet',
    idempotencyKey: crypto.randomUUID(),
    actor: {
      uid: 'agency-admin-1',
      claims: staffClaims({
        role: 'agency_admin',
        municipalityId: 'daet',
        agencyId: 'bfp-daet',
      }),
    },
    now: at(start),
  })
}

beforeEach(async () => {
  if (!available || !env) return
  await env.clearFirestore()
  mocks.adminAuth.getUserByPhoneNumber.mockRejectedValue({ code: 'auth/user-not-found' })
  mocks.adminAuth.setCustomUserClaims.mockResolvedValue(undefined)
})

afterAll(async () => {
  await env?.cleanup()
})

describe('a dispatch nobody answers', () => {
  it('goes to an admin, who can hand it to another responder', async ({ skip }) => {
    if (!available || !env) {
      skip()
      return
    }
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      const rtdb = ctx.database() as any
      state.db = db

      await createResponder(db, 'r1', '+639171234561')
      await createResponder(db, 'r2', '+639171234562')
      // Set by hand: no app or function marks a responder on shift yet.
      await seedResponderShift(rtdb, 'daet', 'r1', true)
      await seedActiveAccount(env, {
        uid: 'admin-1',
        role: 'municipal_admin',
        municipalityId: 'daet',
      })
      const { reportId } = await seedReportAtStatus(db, 'verified', { municipalityId: 'daet' })

      const { dispatchId } = await dispatchResponderCore(db, rtdb, {
        reportId,
        responderUid: 'r1',
        idempotencyKey: crypto.randomUUID(),
        actor: admin,
        now: at(start),
      })
      const dispatch = async () =>
        (await db.collection('dispatches').doc(dispatchId).get()).data() as Record<string, unknown>

      // Still inside the acknowledgement window: leave it alone.
      await monitorDispatchDeadlinesCore(db, { now: start + 60_000, config })
      expect((await dispatch()).status).toBe('pending')

      await monitorDispatchDeadlinesCore(db, { now: start + HOUR_MS, config })
      expect((await dispatch()).status).toBe('needs_admin')

      // The same filter the admin responder picker uses.
      const pickable = await db
        .collection('responders')
        .where('municipalityId', '==', 'daet')
        .where('availabilityStatus', '==', 'available')
        .where('accountStatus', '==', 'active')
        .get()
      expect(pickable.docs.map((d: any) => d.data().displayName).sort()).toEqual([
        'Responder r1',
        'Responder r2',
      ])

      await escalateDispatchCore(db, {
        dispatchId,
        newResponderUid: 'r2',
        idempotencyKey: crypto.randomUUID(),
        actor: admin,
        now: at(start + HOUR_MS),
      })
      expect(await dispatch()).toMatchObject({ status: 'pending', assignedTo: { uid: 'r2' } })

      // The second responder does not answer either: back to the admin.
      await monitorDispatchDeadlinesCore(db, { now: start + 2 * HOUR_MS, config })
      expect((await dispatch()).status).toBe('needs_admin')
    })
  })
})
