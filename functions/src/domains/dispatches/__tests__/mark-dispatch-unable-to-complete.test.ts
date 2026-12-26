import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { Timestamp, type Firestore } from 'firebase-admin/firestore'

const itif = (condition: boolean) => (condition ? it : it.skip)

vi.mock('firebase-admin/database', () => ({
  getDatabase: vi.fn(() => ({})),
}))

const { onCallMock } = vi.hoisted(() => ({
  onCallMock: vi.fn((_config: unknown, handler: unknown) => handler),
}))

vi.mock('firebase-functions/v2/https', async () => {
  const actual = await vi.importActual<typeof import('firebase-functions/v2/https')>(
    'firebase-functions/v2/https',
  )
  return {
    ...actual,
    onCall: onCallMock,
  }
})

let adminDb: Firestore
vi.mock('../../../admin-init.js', () => ({
  get adminDb() {
    return adminDb
  },
}))

import {
  markDispatchUnableToComplete,
  markDispatchUnableToCompleteCore,
} from '../mark-dispatch-unable-to-complete.js'
import { seedActiveAccount } from '../../../__tests__/helpers/seed-factories.js'

const guarded = await guardInitTestEnvironment(
  {
    projectId: 'mark-dispatch-unable-to-complete-test',
    firestore: {
      host: 'localhost',
      port: 8081,
      rules:
        'rules_version = "2"; service cloud.firestore { match /{d=**} { allow read, write: if true; } }',
    },
  },
  'mark-dispatch-unable-to-complete',
)
const testEnv: RulesTestEnvironment | undefined = guarded.env
const available = guarded.available
if (available && testEnv) {
  adminDb = testEnv.unauthenticatedContext().firestore() as unknown as Firestore
}

beforeEach(async () => {
  if (!available || !testEnv) return
  await testEnv.clearFirestore()
})

afterAll(async () => {
  await testEnv?.cleanup()
})

interface SeedDispatchActiveOpts {
  env: RulesTestEnvironment
  dispatchId: string
  reportId: string
  responderUid: string
  status: string
}

async function seedDispatchActive({
  env,
  dispatchId,
  reportId,
  responderUid,
  status,
}: SeedDispatchActiveOpts): Promise<void> {
  await env.withSecurityRulesDisabled(async () => {
    const db = adminTestDb('mark-dispatch-unable-to-complete-test')
    await db
      .collection('dispatches')
      .doc(dispatchId)
      .set({
        dispatchId,
        reportId,
        status,
        assignedTo: {
          uid: responderUid,
          agencyId: 'bfp-daet',
          municipalityId: 'daet',
        },
        dispatchedAt: Date.now(),
        lastStatusAt: Date.now(),
        schemaVersion: 1,
      })
  })
}

async function seedReport(
  env: RulesTestEnvironment,
  reportId: string,
  status: string,
): Promise<void> {
  await env.withSecurityRulesDisabled(async () => {
    const db = adminTestDb('mark-dispatch-unable-to-complete-test')
    await db.collection('reports').doc(reportId).set({
      reportId,
      status,
      municipalityId: 'daet',
      schemaVersion: 1,
      createdAt: Date.now(),
      lastStatusAt: Date.now(),
    })
  })
}

describe('markDispatchUnableToCompleteCore', () => {
  itif(available)(
    'marks an active dispatch unable_to_complete and resets report to verified',
    async () => {
      await seedReport(testEnv!, 'report-1', 'assigned')
      await seedDispatchActive({
        env: testEnv!,
        dispatchId: 'dispatch-1',
        reportId: 'report-1',
        responderUid: 'r1',
        status: 'on_scene',
      })
      await seedActiveAccount(testEnv!, {
        uid: 'r1',
        role: 'responder',
        municipalityId: 'daet',
      })

      await testEnv!.withSecurityRulesDisabled(async () => {
        const db = adminTestDb('mark-dispatch-unable-to-complete-test')
        const result = await markDispatchUnableToCompleteCore(db, {
          dispatchId: 'dispatch-1',
          reason: 'Equipment failure',
          idempotencyKey: crypto.randomUUID(),
          actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        })

        expect(result.status).toBe('unable_to_complete')
        expect(result.dispatchId).toBe('dispatch-1')

        const dispatch = (await db.collection('dispatches').doc('dispatch-1').get()).data()!
        expect(dispatch.status).toBe('unable_to_complete')
        expect(dispatch.unableToCompleteReason).toBe('Equipment failure')

        const report = (await db.collection('reports').doc('report-1').get()).data()!
        expect(report.status).toBe('verified')
      })
    },
  )

  itif(available)('rejects when dispatch is not active', async () => {
    await seedReport(testEnv!, 'report-2', 'assigned')
    await seedDispatchActive({
      env: testEnv!,
      dispatchId: 'dispatch-2',
      reportId: 'report-2',
      responderUid: 'r1',
      status: 'pending',
    })
    await seedActiveAccount(testEnv!, {
      uid: 'r1',
      role: 'responder',
      municipalityId: 'daet',
    })

    await testEnv!.withSecurityRulesDisabled(async () => {
      const db = adminTestDb('mark-dispatch-unable-to-complete-test')
      await expect(
        markDispatchUnableToCompleteCore(db, {
          dispatchId: 'dispatch-2',
          reason: 'Cannot reach',
          idempotencyKey: crypto.randomUUID(),
          actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        }),
      ).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    })
  })

  itif(available)('is idempotent on same key', async () => {
    await seedReport(testEnv!, 'report-3', 'assigned')
    await seedDispatchActive({
      env: testEnv!,
      dispatchId: 'dispatch-3',
      reportId: 'report-3',
      responderUid: 'r1',
      status: 'en_route',
    })
    await seedActiveAccount(testEnv!, {
      uid: 'r1',
      role: 'responder',
      municipalityId: 'daet',
    })

    await testEnv!.withSecurityRulesDisabled(async () => {
      const db = adminTestDb('mark-dispatch-unable-to-complete-test')
      const key = crypto.randomUUID()
      const first = await markDispatchUnableToCompleteCore(db, {
        dispatchId: 'dispatch-3',
        reason: 'Road blocked',
        idempotencyKey: key,
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.now(),
      })
      const second = await markDispatchUnableToCompleteCore(db, {
        dispatchId: 'dispatch-3',
        reason: 'Road blocked',
        idempotencyKey: key,
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.now(),
      })

      expect(second.status).toBe(first.status)

      const dispatches = await db
        .collection('dispatch_events')
        .where('dispatchId', '==', 'dispatch-3')
        .get()
      expect(dispatches.docs).toHaveLength(1)
      expect(dispatches.docs[0]?.data()).toMatchObject({
        type: 'status_changed',
        municipalityId: 'daet',
        agencyId: 'bfp-daet',
        at: expect.any(Number) as number,
        from: 'en_route',
        to: 'unable_to_complete',
        reason: 'Road blocked',
      })
    })
  })

  itif(available)('rejects when caller is not the assigned responder', async () => {
    await seedReport(testEnv!, 'report-4', 'assigned')
    await seedDispatchActive({
      env: testEnv!,
      dispatchId: 'dispatch-4',
      reportId: 'report-4',
      responderUid: 'r1',
      status: 'on_scene',
    })
    await seedActiveAccount(testEnv!, {
      uid: 'r2',
      role: 'responder',
      municipalityId: 'daet',
    })

    await testEnv!.withSecurityRulesDisabled(async () => {
      const db = adminTestDb('mark-dispatch-unable-to-complete-test')
      await expect(
        markDispatchUnableToCompleteCore(db, {
          dispatchId: 'dispatch-4',
          reason: 'Not mine',
          idempotencyKey: crypto.randomUUID(),
          actor: { uid: 'r2', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    })
  })

  itif(available)(
    'marks dispatch unable_to_complete but leaves terminal report unchanged',
    async () => {
      await seedReport(testEnv!, 'report-5', 'closed')
      await seedDispatchActive({
        env: testEnv!,
        dispatchId: 'dispatch-5',
        reportId: 'report-5',
        responderUid: 'r1',
        status: 'on_scene',
      })
      await seedActiveAccount(testEnv!, {
        uid: 'r1',
        role: 'responder',
        municipalityId: 'daet',
      })

      await testEnv!.withSecurityRulesDisabled(async () => {
        const db = adminTestDb('mark-dispatch-unable-to-complete-test')
        const result = await markDispatchUnableToCompleteCore(db, {
          dispatchId: 'dispatch-5',
          reason: 'Equipment failure',
          idempotencyKey: crypto.randomUUID(),
          actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        })

        expect(result.status).toBe('unable_to_complete')

        const dispatch = (await db.collection('dispatches').doc('dispatch-5').get()).data()!
        expect(dispatch.status).toBe('unable_to_complete')

        const report = (await db.collection('reports').doc('report-5').get()).data()!
        expect(report.status).toBe('closed')
      })
    },
  )
})

describe('markDispatchUnableToComplete callable', () => {
  const callCallable = markDispatchUnableToComplete as unknown as (request: {
    auth?: { uid: string; token: { role: string; accountStatus: 'active' } }
    data: { dispatchId: string; reason: string; idempotencyKey: string }
  }) => Promise<{ status: 'unable_to_complete'; dispatchId: string }>

  itif(available)('rejects unauthenticated request', async () => {
    await expect(
      callCallable({
        data: {
          dispatchId: 'dispatch-x',
          reason: 'No gear',
          idempotencyKey: crypto.randomUUID(),
        },
      }),
    ).rejects.toMatchObject({ code: 'unauthenticated' })
  })

  itif(available)('rejects wrong-role request', async () => {
    await expect(
      callCallable({
        auth: {
          uid: 'admin-1',
          token: { role: 'municipal_admin', accountStatus: 'active' },
        },
        data: {
          dispatchId: 'dispatch-x',
          reason: 'No gear',
          idempotencyKey: crypto.randomUUID(),
        },
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
  })
})
