/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
// Runs the real functions end to end, because every link here once passed its
// own tests on hand-written documents that the app never actually produced.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import {
  seedActiveAccount,
  seedReportAtStatus,
  staffClaims,
} from '../../../__tests__/helpers/seed-factories.js'

const state = vi.hoisted((): { db: unknown } => ({ db: null }))
const mocks = vi.hoisted(() => ({
  adminAuth: {
    createUser: vi.fn(),
    setCustomUserClaims: vi.fn(),
    deleteUser: vi.fn(),
  },
  sendFcmToResponder: vi.fn(),
}))
vi.mock('../../../admin-init.js', () => ({
  get adminDb() {
    return state.db
  },
  adminAuth: mocks.adminAuth,
}))
vi.mock('../../ops/fcm-send.js', () => ({
  sendFcmToResponder: mocks.sendFcmToResponder,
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

async function createResponder(db: any, uid: string, phone: string, agencyId = 'bfp-daet') {
  mocks.adminAuth.createUser.mockResolvedValueOnce({ uid })
  await db.collection('agencies').doc(agencyId).set({ displayName: agencyId, shortCode: 'BFP' })
  await createResponderCore(db, {
    displayName: `Responder ${uid}`,
    email: `${uid}@example.com`,
    phone,
    agencyId,
    idempotencyKey: crypto.randomUUID(),
    actor: {
      uid: 'agency-admin-1',
      claims: staffClaims({
        role: 'agency_admin',
        municipalityId: 'daet',
        agencyId,
      }),
    },
    now: at(start),
  })
  await goOnDuty(db, uid)
}

// What the responder app saves once the responder allows notifications.
async function allowAlerts(db: any, uid: string) {
  await db
    .collection('responders')
    .doc(uid)
    .update({ fcmTokens: [`phone-${uid}`], hasFcmToken: true })
}

// A new account is off duty until somebody says that they can be sent.
async function goOnDuty(db: any, uid: string) {
  await db.collection('responders').doc(uid).update({ availabilityStatus: 'available' })
}

async function dispatchNewReport(db: any, responderUid: string): Promise<string> {
  const { reportId } = await seedReportAtStatus(db, 'verified', { municipalityId: 'daet' })
  const { dispatchId } = await dispatchResponderCore(db, {
    reportId,
    responderUid,
    idempotencyKey: crypto.randomUUID(),
    actor: admin,
    now: at(start),
  })
  return dispatchId
}

async function readDispatch(db: any, id: string): Promise<Record<string, any>> {
  return (await db.collection('dispatches').doc(id).get()).data()!
}

beforeEach(async () => {
  if (!available || !env) return
  await env.clearFirestore()
  mocks.adminAuth.setCustomUserClaims.mockResolvedValue(undefined)
  mocks.sendFcmToResponder.mockReset().mockResolvedValue({ warnings: [] })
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
    await env.withSecurityRulesDisabled(async () => {
      const db = adminTestDb('overdue-dispatch-test')
      state.db = db

      await createResponder(db, 'r1', '+639171234561')
      await createResponder(db, 'r2', '+639171234562')
      await seedActiveAccount(env, {
        uid: 'admin-1',
        role: 'municipal_admin',
        municipalityId: 'daet',
      })
      const { reportId } = await seedReportAtStatus(db, 'verified', { municipalityId: 'daet' })

      const { dispatchId } = await dispatchResponderCore(db, {
        reportId,
        responderUid: 'r1',
        idempotencyKey: crypto.randomUUID(),
        actor: admin,
        now: at(start),
      })
      const dispatch = async () =>
        (await db.collection('dispatches').doc(dispatchId).get()).data()! as Record<string, unknown>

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
      const next = `${reportId}_r2`
      expect(await dispatch()).toMatchObject({ status: 'needs_admin', assignedTo: { uid: 'r1' } })
      expect(await readDispatch(db, next)).toMatchObject({
        status: 'pending',
        assignedTo: { uid: 'r2' },
      })

      // The second responder does not answer either: back to the admin.
      await monitorDispatchDeadlinesCore(db, { now: start + 2 * HOUR_MS, config })
      expect((await readDispatch(db, next)).status).toBe('needs_admin')
    })
  })

  it('is handed to another free responder, who is alerted and gets the full time to answer', async ({
    skip,
  }) => {
    if (!available || !env) {
      skip()
      return
    }
    await env.withSecurityRulesDisabled(async () => {
      const db = adminTestDb('overdue-dispatch-test')
      state.db = db
      await createResponder(db, 'r1', '+639171234561')
      await createResponder(db, 'r2', '+639171234562')
      await allowAlerts(db, 'r2')
      const id = await dispatchNewReport(db, 'r1')
      const window = (await readDispatch(db, id)).acknowledgementDeadlineAt - start
      mocks.sendFcmToResponder.mockClear()

      const missedAt = start + HOUR_MS
      const next = id.replace('_r1', '_r2')
      await monitorDispatchDeadlinesCore(db, { now: missedAt, config })
      expect(await readDispatch(db, next)).toMatchObject({
        status: 'pending',
        assignedTo: { uid: 'r2', agencyId: 'bfp-daet', municipalityId: 'daet' },
        acknowledgementDeadlineAt: missedAt + window,
        fcmResult: 'sent',
      })
      expect(mocks.sendFcmToResponder).toHaveBeenCalledTimes(2)
      expect(mocks.sendFcmToResponder).toHaveBeenCalledWith(
        expect.objectContaining({ uid: 'r2', data: expect.objectContaining({ dispatchId: next }) }),
      )
      // The first person may wake up later, and must not go as well.
      expect(mocks.sendFcmToResponder).toHaveBeenCalledWith(
        expect.objectContaining({ uid: 'r1', title: 'Someone else is going' }),
      )

      // Still r2's turn just before the new deadline, and the admin's right after it.
      await monitorDispatchDeadlinesCore(db, { now: missedAt + window - 1, config })
      expect((await readDispatch(db, next)).status).toBe('pending')
      await monitorDispatchDeadlinesCore(db, { now: missedAt + window + 1, config })
      expect((await readDispatch(db, next)).status).toBe('needs_admin')
    })
  })

  it('prefers the same agency and never picks someone busy or unreachable', async ({ skip }) => {
    if (!available || !env) {
      skip()
      return
    }
    await env.withSecurityRulesDisabled(async () => {
      const db = adminTestDb('overdue-dispatch-test')
      state.db = db
      await createResponder(db, 'r1', '+639171234561')
      await createResponder(db, 'busy', '+639171234562')
      await createResponder(db, 'no-alerts', '+639171234563')
      await createResponder(db, 'police', '+639171234564', 'pnp-daet')
      await createResponder(db, 'fire', '+639171234565')
      for (const uid of ['busy', 'police', 'fire']) await allowAlerts(db, uid)
      const busyJob = await dispatchNewReport(db, 'busy')
      // Only responders on a job record telemetry, so 'busy' looks the most active.
      await db
        .collection('responders')
        .doc('busy')
        .update({ lastTelemetryAt: start + HOUR_MS })
      await db.collection('dispatches').doc(busyJob).update({ status: 'on_scene' })
      const id = await dispatchNewReport(db, 'r1')

      await monitorDispatchDeadlinesCore(db, { now: start + HOUR_MS, config })
      expect((await readDispatch(db, id)).replacedBy.uid).toBe('fire')
    })
  })

  it('does not hand two missed dispatches to the same responder', async ({ skip }) => {
    if (!available || !env) {
      skip()
      return
    }
    await env.withSecurityRulesDisabled(async () => {
      const db = adminTestDb('overdue-dispatch-test')
      state.db = db
      await createResponder(db, 'r1', '+639171234561')
      await createResponder(db, 'r2', '+639171234562')
      await createResponder(db, 'r3', '+639171234563')
      await allowAlerts(db, 'r3')
      const ids = [await dispatchNewReport(db, 'r1'), await dispatchNewReport(db, 'r2')]

      await monitorDispatchDeadlinesCore(db, { now: start + HOUR_MS, config })
      const statuses = await Promise.all(ids.map(async (id) => (await readDispatch(db, id)).status))
      expect(statuses.sort()).toEqual(['needs_admin', 'superseded'])
    })
  })
})
