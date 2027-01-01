import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
const itif = (condition: boolean) => (condition ? it : it.skip)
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

import { requestBackup, requestBackupCore } from '../request-backup.js'
import { seedActiveAccount } from '../../../__tests__/helpers/seed-factories.js'

// Top-level await: itif(available) is evaluated at collection time, so a
// beforeAll-set flag would always be false and silently skip every test.
const guarded = await guardInitTestEnvironment(
  {
    projectId: 'request-backup-test',
    firestore: {
      host: 'localhost',
      port: 8081,
      rules:
        'rules_version = "2"; service cloud.firestore { match /{d=**} { allow read, write: if true; } }',
    },
  },
  'request-backup',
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
      })
  })
}

describe('requestBackupCore', () => {
  itif(available)('creates a backup request for an active dispatch', async () => {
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

    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      const result = await requestBackupCore(db, {
        dispatchId: 'dispatch-1',
        reason: 'Need additional units',
        idempotencyKey: crypto.randomUUID(),
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.now(),
      })

      expect(result.status).toBe('requested')
      expect(result.backupRequestId).toBeDefined()

      const backup = (
        await db.collection('backup_requests').doc(result.backupRequestId).get()
      ).data()
      expect(backup).toMatchObject({
        dispatchId: 'dispatch-1',
        reportId: 'report-1',
        reason: 'Need additional units',
        status: 'pending',
      })

      // The admin screens watch the dispatch, so the call for help must be on it.
      const dispatch = await db.collection('dispatches').doc('dispatch-1').get()
      expect(dispatch.data()).toMatchObject({
        backupRequestedAt: expect.any(Number),
        backupReason: 'Need additional units',
      })

      const notifications = await db
        .collection('admin_notifications')
        .where('type', '==', 'backup_requested')
        .get()
      expect(notifications.docs).toHaveLength(1)
    })
  })

  itif(available)('rejects when dispatch is not active', async () => {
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

    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      await expect(
        requestBackupCore(db, {
          dispatchId: 'dispatch-2',
          reason: 'Need help',
          idempotencyKey: crypto.randomUUID(),
          actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        }),
      ).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    })
  })

  itif(available)('counts also when it gets here after the end of the job', async () => {
    const ask = (status: string) => {
      const dispatchId = `late-${status}`
      const seed = { env: testEnv!, dispatchId, reportId: 'report-5', responderUid: 'r1', status }
      return seedDispatchActive(seed).then(() =>
        testEnv!.withSecurityRulesDisabled(async (ctx) => {
          await requestBackupCore(ctx.firestore() as unknown as Firestore, {
            ...{ dispatchId, reason: 'Ambulance', idempotencyKey: crypto.randomUUID() },
            actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
            now: Timestamp.now(),
          })
        }),
      )
    }
    for (const over of ['resolved', 'cancelled', 'superseded', 'unable_to_complete']) {
      await expect(ask(over)).resolves.toBeUndefined()
    }
    await expect(ask('declined')).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
  })

  itif(available)('opens a closed incident again, so that somebody can be sent', async () => {
    const seed = { dispatchId: 'late', reportId: 'report-6', responderUid: 'r1' }
    await seedDispatchActive({ env: testEnv!, ...seed, status: 'cancelled' })
    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      await db.collection('reports').doc('report-6').set({ status: 'closed' })
      await requestBackupCore(db, {
        ...{ dispatchId: 'late', reason: 'Ambulance', idempotencyKey: crypto.randomUUID() },
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.now(),
      })
      const read = async (path: string) => (await db.doc(path).get()).data()
      expect(await read('reports/report-6')).toMatchObject({ status: 'reopened' })
      // Every list of the office finds it by this, although the team is off the job.
      expect(await read('dispatches/late')).toMatchObject({ helpOpen: true })
    })
  })

  itif(available)('is idempotent on same key', async () => {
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

    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      const key = crypto.randomUUID()
      const first = await requestBackupCore(db, {
        dispatchId: 'dispatch-3',
        reason: 'Need more units',
        idempotencyKey: key,
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.now(),
      })
      const second = await requestBackupCore(db, {
        dispatchId: 'dispatch-3',
        reason: 'Need more units',
        idempotencyKey: key,
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.now(),
      })

      expect(second.backupRequestId).toBe(first.backupRequestId)

      const backups = await db.collection('backup_requests').get()
      expect(backups.docs).toHaveLength(1)
    })
  })

  itif(available)('rejects when caller is not the assigned responder', async () => {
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

    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      await expect(
        requestBackupCore(db, {
          dispatchId: 'dispatch-4',
          reason: 'Need help',
          idempotencyKey: crypto.randomUUID(),
          actor: { uid: 'r2', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    })
  })
})

describe('requestBackup callable', () => {
  const callCallable = requestBackup as unknown as (request: {
    auth?: { uid: string; token: { role: string; accountStatus: 'active' } }
    data: { dispatchId: string; reason: string; idempotencyKey: string }
  }) => Promise<{ status: 'requested'; backupRequestId: string }>

  itif(available)('rejects unauthenticated request', async () => {
    await expect(
      callCallable({
        data: {
          dispatchId: 'dispatch-x',
          reason: 'Need help',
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
          reason: 'Need help',
          idempotencyKey: crypto.randomUUID(),
        },
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
  })
})
