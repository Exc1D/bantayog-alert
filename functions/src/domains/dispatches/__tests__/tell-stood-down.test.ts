import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import {
  seedDispatch,
  seedReportAtStatus,
  staffClaims,
} from '../../../__tests__/helpers/seed-factories.js'

const { sent } = vi.hoisted(() => ({ sent: vi.fn(() => Promise.resolve({ warnings: [] })) }))
vi.mock('../../ops/fcm-send.js', () => ({ sendFcmToResponder: sent, sendFcmToCitizen: sent }))
vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))

import { cancelDispatchCore } from '../cancel-dispatch.js'
import { escalateDispatchCore } from '../escalate-dispatch.js'
import { closeReportCore } from '../../reports/close-report.js'

const PROJECT = 'tell-stood-down-test'
const guarded = await guardInitTestEnvironment(
  { projectId: PROJECT, firestore: { host: 'localhost', port: 8081 } },
  'tell-stood-down',
)
const run = it.runIf(guarded.available)
const db = adminTestDb(PROJECT)
const admin = {
  uid: 'admin-1',
  claims: staffClaims({ role: 'municipal_admin', municipalityId: 'daet' }),
}

beforeEach(async () => {
  sent.mockClear()
  await guarded.env?.clearFirestore()
})
afterAll(async () => {
  await guarded.env?.cleanup()
})

async function teamGoing(status: 'pending' | 'en_route' | 'declined') {
  const { reportId } = await seedReportAtStatus(db, 'assigned', { municipalityId: 'daet' })
  const { dispatchId } = await seedDispatch(db, {
    reportId,
    responderUid: 'r1',
    municipalityId: 'daet',
    status,
  })
  await db.collection('reports').doc(reportId).update({ currentDispatchId: dispatchId })
  await db
    .collection('dispatches')
    .doc(dispatchId)
    .update({
      incident: {
        reportType: 'fire',
        severity: 'high',
        municipalityLabel: 'Daet',
        barangayId: 'Bagasbas',
      },
    })
  return { reportId, dispatchId }
}

describe('a team that is not needed any more is told', () => {
  run('when the office calls the team off', async () => {
    const { reportId, dispatchId } = await teamGoing('en_route')
    const call = {
      dispatchId,
      reason: 'admin_error' as const,
      idempotencyKey: crypto.randomUUID(),
      actor: admin,
      now: Timestamp.now(),
    }
    await cancelDispatchCore(db, call)
    // The office's phone asks again when the answer got lost.
    await cancelDispatchCore(db, call)

    expect(sent).toHaveBeenCalledExactlyOnceWith({
      uid: 'r1',
      title: 'Called off. You can stop.',
      fil: {
        title: 'Kanselado na. Puwede ka nang huminto.',
        body: 'Sunog sa Bagasbas, Daet. Hindi ka na kailangan doon.',
      },
      body: 'Fire in Bagasbas, Daet. You are not needed there any more.',
      data: { kind: 'called_off', dispatchId, reportId },
    })
  })

  run('when the office closes the incident', async () => {
    const { reportId, dispatchId } = await teamGoing('en_route')
    await db.collection('reports').doc(reportId).update({ status: 'en_route' })
    await closeReportCore(db, {
      reportId,
      closureSummary: 'False alarm',
      idempotencyKey: crypto.randomUUID(),
      actor: { uid: 'admin-1', claims: { role: 'municipal_admin', municipalityId: 'daet' } },
      now: Timestamp.now(),
    })

    expect(sent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        uid: 'r1',
        title: 'Called off. You can stop.',
        data: { kind: 'called_off', dispatchId, reportId },
      }),
    )
  })

  async function giveTo(dispatchId: string) {
    await db.collection('responders').doc('r2').set({
      accountStatus: 'active',
      availabilityStatus: 'available',
      agencyId: 'bfp-daet',
      municipalityId: 'daet',
    })
    await escalateDispatchCore(db, {
      dispatchId,
      newResponderUid: 'r2',
      idempotencyKey: crypto.randomUUID(),
      actor: admin,
      now: Timestamp.now(),
    })
  }

  run('when someone else is sent instead', async () => {
    const { reportId, dispatchId } = await teamGoing('pending')
    await giveTo(dispatchId)

    expect(sent).toHaveBeenCalledWith({
      uid: 'r1',
      title: 'Someone else is going',
      fil: expect.objectContaining({ title: 'Iba na ang pupunta' }),
      body: 'Fire in Bagasbas, Daet. You are not needed there any more.',
      data: { kind: 'called_off', dispatchId, reportId },
    })
  })

  run('but not a person who already said no', async () => {
    const { dispatchId } = await teamGoing('declined')
    await giveTo(dispatchId)

    expect(sent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ uid: 'r2' }))
  })

  run('and an alert that fails never undoes the decision', async () => {
    const { dispatchId } = await teamGoing('en_route')
    sent.mockRejectedValueOnce(new Error('no line'))
    await cancelDispatchCore(db, {
      dispatchId,
      reason: 'admin_error',
      idempotencyKey: crypto.randomUUID(),
      actor: admin,
      now: Timestamp.now(),
    })
    const saved = await db.collection('dispatches').doc(dispatchId).get()
    expect(saved.data()?.status).toBe('cancelled')
  })
})
