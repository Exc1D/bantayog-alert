import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from 'vitest'
import { type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { Timestamp, type Firestore } from 'firebase-admin/firestore'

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

import { triggerSOS, triggerSosCore } from '../trigger-sos.js'
import { seedActiveAccount } from '../../../__tests__/helpers/seed-factories.js'

let testEnv: RulesTestEnvironment | undefined
let available = false

beforeAll(async () => {
  const guarded = await guardInitTestEnvironment(
    {
      projectId: 'trigger-sos-test',
      firestore: {
        host: 'localhost',
        port: 8081,
        rules:
          'rules_version = "2"; service cloud.firestore { match /{d=**} { allow read, write: if true; } }',
      },
    },
    'trigger-sos',
  )
  testEnv = guarded.env
  available = guarded.available
  if (!available) return
  adminDb = testEnv!.unauthenticatedContext().firestore() as unknown as Firestore
})

beforeEach(async ({ skip }) => {
  if (!available || !testEnv) return skip()
  await testEnv.clearFirestore()
})

afterAll(async () => {
  await testEnv?.cleanup()
})

async function seedDispatchActive(
  env: RulesTestEnvironment,
  dispatchId: string,
  reportId: string,
  responderUid: string,
  status: string,
  overrides: Record<string, unknown> = {},
): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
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
        ...overrides,
      })
  })
}

describe('triggerSosCore', () => {
  it('sets sosTriggeredAt for an active dispatch', async () => {
    await seedDispatchActive(testEnv!, 'dispatch-1', 'report-1', 'r1', 'on_scene')
    await seedActiveAccount(testEnv!, {
      uid: 'r1',
      role: 'responder',
      municipalityId: 'daet',
    })

    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      const result = await triggerSosCore(db, {
        dispatchId: 'dispatch-1',
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.now(),
      })

      expect(result.status).toBe('sos_triggered')

      const dispatch = (await db.collection('dispatches').doc('dispatch-1').get()).data()
      expect(dispatch?.sosTriggeredAt).toBeDefined()

      const notifications = await db
        .collection('admin_notifications')
        .where('type', '==', 'sos_triggered')
        .get()
      expect(notifications.docs).toHaveLength(1)
    })
  })

  it('rejects when SOS already triggered (rate limit)', async () => {
    await seedDispatchActive(testEnv!, 'dispatch-2', 'report-2', 'r1', 'on_scene', {
      sosTriggeredAt: Date.now(),
    })
    await seedActiveAccount(testEnv!, {
      uid: 'r1',
      role: 'responder',
      municipalityId: 'daet',
    })

    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      await expect(
        triggerSosCore(db, {
          dispatchId: 'dispatch-2',
          actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        }),
      ).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    })
  })

  it.each(['pending', 'cancelled', 'superseded', 'needs_admin', 'resolved', 'unable_to_complete'])(
    'gets through although the job is %s: the person may still be out there',
    async (status) => {
      const lastStatusAt = Date.now() - 11 * 60 * 60 * 1000
      await seedDispatchActive(testEnv!, 'dispatch-3', 'report-3', 'r1', status, { lastStatusAt })
      await testEnv!.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore() as unknown as Firestore
        await triggerSosCore(db, {
          dispatchId: 'dispatch-3',
          actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        })
        const dispatch = (await db.collection('dispatches').doc('dispatch-3').get()).data()
        expect(dispatch).toMatchObject({ sosOpen: true, sosByUid: 'r1', status })
      })
    },
  )

  it('rejects a job that was over long ago', async () => {
    const long = Date.now() - 13 * 60 * 60 * 1000
    const times = { dispatchedAt: long, statusUpdatedAt: long, lastStatusAt: long }
    await seedDispatchActive(testEnv!, 'dispatch-5', 'report-5', 'r1', 'resolved', times)
    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      await expect(
        triggerSosCore(db, {
          dispatchId: 'dispatch-5',
          actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        }),
      ).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    })
  })

  it('rejects when caller is not the assigned responder', async () => {
    await seedDispatchActive(testEnv!, 'dispatch-4', 'report-4', 'r1', 'on_scene')
    await seedActiveAccount(testEnv!, {
      uid: 'r2',
      role: 'responder',
      municipalityId: 'daet',
    })

    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      await expect(
        triggerSosCore(db, {
          dispatchId: 'dispatch-4',
          actor: { uid: 'r2', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    })
  })
})

describe('triggerSOS callable', () => {
  const callCallable = triggerSOS as unknown as (request: {
    auth?: { uid: string; token: { role: string; accountStatus: 'active' } }
    data: { dispatchId: string }
  }) => Promise<{ status: 'sos_triggered'; dispatchId: string }>

  it('rejects unauthenticated request', async () => {
    await expect(
      callCallable({
        data: { dispatchId: 'dispatch-x' },
      }),
    ).rejects.toMatchObject({ code: 'unauthenticated' })
  })

  it('rejects wrong-role request', async () => {
    await expect(
      callCallable({
        auth: {
          uid: 'admin-1',
          token: { role: 'municipal_admin', accountStatus: 'active' },
        },
        data: { dispatchId: 'dispatch-x' },
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
  })
})
