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

import {
  submitResponderWitnessedReport,
  submitResponderWitnessedReportCore,
} from '../submit-responder-witnessed-report.js'
import { seedActiveAccount } from '../../../__tests__/helpers/seed-factories.js'

// Top-level await: itif(available) is evaluated at collection time, so a
// beforeAll-set flag would always be false and silently skip every test.
const guarded = await guardInitTestEnvironment(
  {
    projectId: 'submit-responder-witnessed-report-test',
    firestore: {
      host: 'localhost',
      port: 8081,
      rules:
        'rules_version = "2"; service cloud.firestore { match /{d=**} { allow read, write: if true; } }',
    },
  },
  'submit-responder-witnessed-report',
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

describe('submitResponderWitnessedReportCore', () => {
  itif(available)('creates a responder-witnessed report for an active dispatch', async () => {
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
      const result = await submitResponderWitnessedReportCore(db, {
        dispatchId: 'dispatch-1',
        reportType: 'flood',
        description: 'Water rising fast',
        severity: 'high',
        publicLocation: { lat: 14.1134, lng: 122.9554 },
        idempotencyKey: crypto.randomUUID(),
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.now(),
      })

      expect(result.reportId).toBeDefined()
      expect(result.publicTrackingRef).toBeDefined()

      const report = (await db.collection('reports').doc(result.reportId).get()).data()
      expect(report).toMatchObject({
        source: 'responder_witness',
        witnessPriorityFlag: true,
        reporterRole: 'responder',
        status: 'new',
        reportType: 'flood',
        severity: 'high',
      })

      const ops = (await db.collection('report_ops').doc(result.reportId).get()).data()
      expect(ops?.witnessPriorityFlag).toBe(true)

      const notifications = await db
        .collection('admin_notifications')
        .where('type', '==', 'responder_witness_report')
        .get()
      expect(notifications.docs).toHaveLength(1)
    })
  })

  itif(available)('takes what a responder saw without having a job', async () => {
    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      const claims = { role: 'responder', municipalityId: 'daet', agencyId: 'bfp-daet' }
      const seen = (own: Partial<typeof claims>) =>
        submitResponderWitnessedReportCore(db, {
          reportType: 'fire',
          description: 'Smoke behind the market',
          severity: 'high',
          publicLocation: { lat: 14.1134, lng: 122.9554 },
          idempotencyKey: crypto.randomUUID(),
          actor: { uid: 'r1', claims: { ...own, role: 'responder' } },
          now: Timestamp.now(),
        })

      const { reportId } = await seen(claims)
      const ops = (await db.collection('report_ops').doc(reportId).get()).data()
      expect(ops).toMatchObject({ municipalityId: 'daet', agencyIds: ['bfp-daet'] })
      await expect(seen({ municipalityId: 'daet' })).rejects.toMatchObject({
        code: 'FAILED_PRECONDITION',
      })
    })
  })

  itif(available)('claims the responder’s photo so it attaches to the report', async () => {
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
    const photoUploadId = '0f8fad5b-d9cb-469f-a165-70867728950e'

    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      const result = await submitResponderWitnessedReportCore(db, {
        dispatchId: 'dispatch-1',
        reportType: 'fire',
        description: 'Second floor burning',
        severity: 'high',
        publicLocation: { lat: 14.1134, lng: 122.9554 },
        photoUploadId,
        idempotencyKey: crypto.randomUUID(),
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.fromMillis(1700000000000),
      })

      const report = (await db.collection('reports').doc(result.reportId).get()).data()
      expect(report).toMatchObject({ mediaRefs: [photoUploadId], hasPhotoAndGPS: true })
      // attachPendingMedia moves the photo under the report once it is stripped.
      const claim = (await db.collection('pending_media').doc(photoUploadId).get()).data()
      expect(claim).toEqual({
        reportId: result.reportId,
        municipalityId: 'daet',
        reporterUid: 'r1',
        claimedAt: 1700000000000,
      })
    })
  })

  itif(available)('does not take a photo that another user uploaded', async () => {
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
    const photoUploadId = '1f8fad5b-d9cb-469f-a165-70867728950e'
    const othersPhoto = {
      ownerUid: 'someone-else',
      bucket: 'demo-bucket',
      storagePath: `staged/someone-else/${photoUploadId}`,
      strippedAt: 1699999999000,
      mimeType: 'image/jpeg',
    }

    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore
      await db.collection('pending_media').doc(photoUploadId).set(othersPhoto)
      await submitResponderWitnessedReportCore(db, {
        dispatchId: 'dispatch-1',
        reportType: 'fire',
        description: 'Second floor burning',
        severity: 'high',
        publicLocation: { lat: 14.1134, lng: 122.9554 },
        photoUploadId,
        idempotencyKey: crypto.randomUUID(),
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.fromMillis(1700000000000),
      })

      const doc = (await db.collection('pending_media').doc(photoUploadId).get()).data()
      expect(doc).toEqual(othersPhoto)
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
        submitResponderWitnessedReportCore(db, {
          dispatchId: 'dispatch-2',
          reportType: 'flood',
          description: 'Water rising',
          severity: 'high',
          publicLocation: { lat: 14.1134, lng: 122.9554 },
          idempotencyKey: crypto.randomUUID(),
          actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        }),
      ).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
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
      const first = await submitResponderWitnessedReportCore(db, {
        dispatchId: 'dispatch-3',
        reportType: 'fire',
        description: 'Smoke visible',
        severity: 'medium',
        publicLocation: { lat: 14.1134, lng: 122.9554 },
        idempotencyKey: key,
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.now(),
      })
      const second = await submitResponderWitnessedReportCore(db, {
        dispatchId: 'dispatch-3',
        reportType: 'fire',
        description: 'Smoke visible',
        severity: 'medium',
        publicLocation: { lat: 14.1134, lng: 122.9554 },
        idempotencyKey: key,
        actor: { uid: 'r1', claims: { role: 'responder', municipalityId: 'daet' } },
        now: Timestamp.now(),
      })

      expect(second.reportId).toBe(first.reportId)

      const reports = await db
        .collection('reports')
        .where('source', '==', 'responder_witness')
        .get()
      expect(reports.docs).toHaveLength(1)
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
        submitResponderWitnessedReportCore(db, {
          dispatchId: 'dispatch-4',
          reportType: 'flood',
          description: 'Water rising',
          severity: 'high',
          publicLocation: { lat: 14.1134, lng: 122.9554 },
          idempotencyKey: crypto.randomUUID(),
          actor: { uid: 'r2', claims: { role: 'responder', municipalityId: 'daet' } },
          now: Timestamp.now(),
        }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    })
  })
})

describe('submitResponderWitnessedReport callable', () => {
  const callCallable = submitResponderWitnessedReport as unknown as (request: {
    auth?: { uid: string; token: { role: string; accountStatus: 'active' } }
    data: Record<string, unknown>
  }) => Promise<{ reportId: string; publicTrackingRef: string }>

  itif(available)('rejects unauthenticated request', async () => {
    await expect(
      callCallable({
        data: {
          dispatchId: 'dispatch-x',
          reportType: 'flood',
          description: 'Water rising',
          severity: 'high',
          publicLocation: { lat: 14.1134, lng: 122.9554 },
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
          reportType: 'flood',
          description: 'Water rising',
          severity: 'high',
          publicLocation: { lat: 14.1134, lng: 122.9554 },
          idempotencyKey: crypto.randomUUID(),
        },
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
  })
})
