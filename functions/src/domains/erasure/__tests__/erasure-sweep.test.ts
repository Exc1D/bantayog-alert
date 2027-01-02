/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
const itif = (condition: boolean) => (condition ? it : it.skip)
import { erasureSweepCore } from '../erasure-sweep.js'

const mockUpdateUser = vi.hoisted(() => vi.fn())
const mockDeleteUser = vi.hoisted(() => vi.fn())
const mockGetFiles = vi.hoisted(() => vi.fn().mockResolvedValue([[]]))
const mockDeleteFile = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))

vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ updateUser: mockUpdateUser, deleteUser: mockDeleteUser }),
}))
vi.mock('firebase-admin/storage', () => ({
  getStorage: () => ({
    bucket: () => ({
      getFiles: mockGetFiles,
      file: (path: string) => ({
        delete: (): Promise<void> => mockDeleteFile(path) as Promise<void>,
      }),
    }),
  }),
}))
vi.mock('../../ops/audit-stream.js', () => ({ streamAuditEvent: vi.fn() }))

// Top-level await, not beforeAll: itif(available) is decided when tests are
// collected, so setting `available` in beforeAll skipped this whole suite.
const guarded = await guardInitTestEnvironment(
  {
    projectId: 'erasure-sweep-test',
    firestore: { host: 'localhost', port: 8081 },
  },
  'erasure-sweep',
)
const env: RulesTestEnvironment | undefined = guarded.env
const available = guarded.available

async function seedApprovedRequest(
  db: any,
  id: string,
  citizenUid: string,
  status = 'approved_pending_anonymization',
  legalHold = false,
) {
  await db.collection('erasure_requests').doc(id).set({
    citizenUid,
    status,
    legalHold,
    requestedAt: Date.now(),
  })
  await db.collection('erasure_active').doc(citizenUid).set({ citizenUid, createdAt: Date.now() })
  // Seed a report shaped like processInboxItem writes it: the reporter's uid
  // lives only in report_private, never on the report itself.
  await db.collection('reports').doc('report-1').set({
    municipalityId: 'daet',
    status: 'new',
  })
  await db
    .collection('report_private')
    .doc('report-1')
    .set({
      reporterUid: citizenUid,
      municipalityId: 'daet',
      citizenName: 'Juan dela Cruz',
      rawPhone: '+639171234567',
      contactPhone: '+639171234567',
      gpsExact: { lat: 14.1, lng: 122.9 },
      addressText: '123 Main St',
      exactLocation: { lat: 14.123456, lng: 122.987654 },
      reportId: 'report-1',
    })
  // The raw submission keeps its own copy of the phone and exact location.
  await db
    .collection('report_inbox')
    .doc('inbox-mine')
    .set({
      reporterUid: citizenUid,
      payload: { contact: { phone: '+639171234567' }, exactLocation: { lat: 14.1, lng: 122.9 } },
    })
  await db.collection('report_contacts').doc('report-1').set({
    email: 'juan@example.com',
    phone: '+639171234567',
    reportId: 'report-1',
  })
}

beforeEach(async () => {
  mockUpdateUser.mockReset()
  mockDeleteUser.mockReset()
  mockGetFiles.mockReset()
  mockDeleteFile.mockReset()
  mockUpdateUser.mockResolvedValue(undefined)
  mockDeleteUser.mockResolvedValue(undefined)
  mockGetFiles.mockResolvedValue([[]])
  if (!env) return
  await env.clearFirestore()
})

afterAll(async () => {
  await env?.cleanup()
})

describe('erasureSweepCore', () => {
  itif(available)(
    'anonymizes report fields, deletes storage, and deletes Auth on approved request',
    async () => {
      await env!.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore() as any
        const { getAuth } = await import('firebase-admin/auth')
        const { getStorage } = await import('firebase-admin/storage')
        await seedApprovedRequest(db, 'req-1', 'uid-citizen')
        await db
          .collection('report_ops')
          .doc('report-1')
          .set({
            reportId: 'report-1',
            status: 'resolved',
            triage: {
              peopleTrapped: true,
              peopleInjured: false,
              locationConfidence: 'exact',
              urgencyReason: 'Lola Ana, 80, cannot walk',
              vulnerableGroups: ['older_adult', 'pregnant'],
              peopleNeedingHelp: 3,
              peoplePosition: 'roof',
            },
          })
        await db
          .collection('dispatches')
          .doc('report-1_r1')
          .set({
            reportId: 'report-1',
            status: 'resolved',
            reporterContactPhone: '+639171234567',
            lifeSafety: {
              trapped: true,
              injured: false,
              urgencyReason: 'Lola Ana, 80, cannot walk',
            },
          })

        // A photo attached by attachPendingMedia, listed under the report
        await db
          .collection('reports')
          .doc('report-1')
          .collection('media')
          .doc('upload-1')
          .set({ uploadId: 'upload-1', storagePath: 'report_media/daet/report-1/upload-1' })
        await db
          .collection('report_inbox')
          .doc('inbox-someone-else')
          .set({ reporterUid: 'uid-other', payload: { contact: { phone: '+639170000000' } } })
        // A stray file in the report's folder that no media doc names
        mockGetFiles.mockResolvedValueOnce([
          [
            {
              delete: (): Promise<void> =>
                mockDeleteFile('report_media/daet/report-1/stray.jpg') as Promise<void>,
            },
          ],
        ])

        await db.collection('dispatch_contacts').doc('report-1_r1').set({
          reportId: 'report-1',
          responderUid: 'r1',
          phone: '+639171234567',
        })

        const result = await erasureSweepCore({ db, auth: getAuth(), storage: getStorage() })
        expect(result.processed).toBe(1)

        // The citizen's report was found through report_private
        const reportSnap = await db.collection('reports').doc('report-1').get()
        expect(reportSnap.data().submittedBy).toBe('citizen_deleted')
        expect(reportSnap.data().mediaRedacted).toBe(true)

        // report_private PII nulled
        const privateSnap = await db.collection('report_private').doc('report-1').get()
        expect(privateSnap.data().citizenName).toBeNull()
        expect(privateSnap.data().rawPhone).toBeNull()
        expect(privateSnap.data().contactPhone).toBeNull()
        expect(privateSnap.data().phonesBefore).toBeNull()
        expect(privateSnap.data().exactLocation).toBeNull()

        // The copy given to the responder is erased too
        const dispatchSnap = await db.collection('dispatches').doc('report-1_r1').get()
        expect(dispatchSnap.data().reporterContactPhone).toBeNull()
        const contactCopy = await db.collection('dispatch_contacts').doc('report-1_r1').get()
        expect(contactCopy.data().phone).toBeNull()
        // The citizen's own words go; the yes/no flags stay for the incident record
        expect(dispatchSnap.data().lifeSafety).toEqual({ trapped: true, injured: false })
        // Free text and health status go; what the incident record needs stays.
        const opsSnap = await db.collection('report_ops').doc('report-1').get()
        expect(opsSnap.data().triage).toEqual({
          peopleTrapped: true,
          peopleInjured: false,
          locationConfidence: 'exact',
          peopleNeedingHelp: 3,
          peoplePosition: 'roof',
        })

        // report_contacts nulled
        const contactSnap = await db.collection('report_contacts').doc('report-1').get()
        expect(contactSnap.data().email).toBeNull()

        // Auth deleted (last)
        expect(mockDeleteUser).toHaveBeenCalledWith('uid-citizen')

        // Photos deleted where attachPendingMedia put them, and their records too
        expect(mockDeleteFile).toHaveBeenCalledWith('report_media/daet/report-1/upload-1')
        expect(mockGetFiles).toHaveBeenCalledWith({ prefix: 'report_media/daet/report-1/' })
        expect(mockGetFiles).toHaveBeenCalledWith({ prefix: 'team_media/report-1/' })
        expect(mockDeleteFile).toHaveBeenCalledWith('report_media/daet/report-1/stray.jpg')
        const mediaSnap = await db.collection('reports').doc('report-1').collection('media').get()
        expect(mediaSnap.empty).toBe(true)
        // Uploads that never reached a report
        expect(mockGetFiles).toHaveBeenCalledWith({ prefix: 'pending/uid-citizen/' })
        expect(mockGetFiles).toHaveBeenCalledWith({ prefix: 'staged/uid-citizen/' })

        // The raw submission copy is gone; other citizens' are untouched
        const inboxSnap = await db.collection('report_inbox').doc('inbox-mine').get()
        expect(inboxSnap.exists).toBe(false)
        const otherInbox = await db.collection('report_inbox').doc('inbox-someone-else').get()
        expect(otherInbox.exists).toBe(true)

        // Sentinel deleted
        const sentinel = await db.collection('erasure_active').doc('uid-citizen').get()
        expect(sentinel.exists).toBe(false)

        // Status completed
        const reqSnap = await db.collection('erasure_requests').doc('req-1').get()
        expect(reqSnap.data().status).toBe('completed')
        // Saved before anonymizing, so a resumed run can still find them
        expect(reqSnap.data().reportIds).toEqual(['report-1'])
      })
    },
  )

  itif(available)(
    'finishes the cleanup when resuming a run that already anonymized the reports',
    async () => {
      await env!.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore() as any
        const { getAuth } = await import('firebase-admin/auth')
        const { getStorage } = await import('firebase-admin/storage')
        await seedApprovedRequest(db, 'req-resume', 'uid-resume')
        // State left by a run that timed out right after step 2.
        await db.collection('reports').doc('report-1').update({ submittedBy: 'citizen_deleted' })
        await db
          .collection('erasure_requests')
          .doc('req-resume')
          .update({
            status: 'executing',
            executionStartedAt: Date.now() - 24 * 60 * 60 * 1000,
            checkpoint: 'reports_anonymized',
            reportIds: ['report-1'],
          })
        await db.collection('dispatches').doc('report-1_r1').set({
          reportId: 'report-1',
          status: 'resolved',
          reporterContactPhone: '+639171234567',
        })

        const result = await erasureSweepCore({ db, auth: getAuth(), storage: getStorage() })
        expect(result.processed).toBe(1)

        const privateSnap = await db.collection('report_private').doc('report-1').get()
        expect(privateSnap.data().rawPhone).toBeNull()
        expect(privateSnap.data().exactLocation).toBeNull()
        const dispatchSnap = await db.collection('dispatches').doc('report-1_r1').get()
        expect(dispatchSnap.data().reporterContactPhone).toBeNull()
        const contactSnap = await db.collection('report_contacts').doc('report-1').get()
        expect(contactSnap.data().phone).toBeNull()
        expect(mockGetFiles).toHaveBeenCalledWith({ prefix: 'report_media/daet/report-1/' })
      })
    },
  )

  itif(available)('skips records with legalHold === true', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      const { getAuth } = await import('firebase-admin/auth')
      const { getStorage } = await import('firebase-admin/storage')
      await seedApprovedRequest(db, 'req-held', 'uid-held', 'approved_pending_anonymization', true)

      const result = await erasureSweepCore({ db, auth: getAuth(), storage: getStorage() })
      expect(result.processed).toBe(0)
      expect(result.skippedHeld).toBe(1)
      expect(mockDeleteUser).not.toHaveBeenCalled()
    })
  })

  itif(available)('deletes what they posted, and their profile', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      const { getAuth } = await import('firebase-admin/auth')
      const { getStorage } = await import('firebase-admin/storage')
      await seedApprovedRequest(db, 'req-posts', 'uid-gone')
      await db.doc('situation_updates/mine').set({ authorUid: 'uid-gone', body: 'My street' })
      await db.doc('situation_updates/mine/reports/f1').set({ reporterUid: 'uid-other' })
      await db.doc('situation_updates/theirs').set({ authorUid: 'uid-other', body: 'Dry here' })
      const stop = { kind: 'posting_stop', uid: 'uid-gone', lastWords: 'My street' }
      await db.doc('moderation_incidents/posting_stop:daet:uid-gone').set(stop)
      await db.doc('moderation_incidents/log').set({ uid: 'uid-gone', action: 'stopped' })
      await db.doc('users/uid-gone').set({ displayName: 'Ana' })
      await db.doc('phones/p1').set({ token: 'phone', uids: ['uid-gone'] })
      // A guest's sign-in is cleaned up after a month, and the office can take longer.
      mockDeleteUser.mockRejectedValue(
        Object.assign(new Error('no user'), { code: 'auth/user-not-found' }),
      )

      const result = await erasureSweepCore({ db, auth: getAuth(), storage: getStorage() })
      expect(result).toMatchObject({ processed: 1, deadLettered: 0 })
      const isThere = async (path: string) => (await db.doc(path).get()).exists
      expect(await isThere('situation_updates/mine')).toBe(false)
      expect(await isThere('situation_updates/mine/reports/f1')).toBe(false)
      expect(await isThere('moderation_incidents/posting_stop:daet:uid-gone')).toBe(false)
      expect(await isThere('users/uid-gone')).toBe(false)
      expect(await isThere('phones/p1')).toBe(false)
      expect(await isThere('situation_updates/theirs')).toBe(true)
      // What an office did stays written down. It holds none of their words.
      expect(await isThere('moderation_incidents/log')).toBe(true)
    })
  })

  itif(available)("leaves other people's reports alone", async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      const { getAuth } = await import('firebase-admin/auth')
      const { getStorage } = await import('firebase-admin/storage')
      await seedApprovedRequest(db, 'req-pseudo', 'uid-pseudo')
      await db.collection('reports').doc('pseudo-report').set({
        municipalityId: 'daet',
        status: 'new',
      })
      await db
        .collection('report_private')
        .doc('pseudo-report')
        .set({ reporterUid: 'uid-someone-else', contactPhone: '+639170000000' })

      const result = await erasureSweepCore({ db, auth: getAuth(), storage: getStorage() })
      expect(result.processed).toBe(1)
      const pseudoSnap = await db.collection('reports').doc('pseudo-report').get()
      expect(pseudoSnap.data().submittedBy).toBeUndefined()
      const pseudoPrivate = await db.collection('report_private').doc('pseudo-report').get()
      expect(pseudoPrivate.data().contactPhone).toBe('+639170000000')
    })
  })

  itif(available)(
    'dead-letters and re-enables Auth on erasure failure when re-enable succeeds',
    async () => {
      await env!.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore() as any
        const { getAuth } = await import('firebase-admin/auth')
        const { getStorage } = await import('firebase-admin/storage')
        await seedApprovedRequest(db, 'req-fail', 'uid-fail')
        // Force Auth delete to throw
        mockDeleteUser.mockRejectedValueOnce(new Error('auth error'))

        const result = await erasureSweepCore({ db, auth: getAuth(), storage: getStorage() })
        expect(result.deadLettered).toBe(1)

        const reqSnap = await db.collection('erasure_requests').doc('req-fail').get()
        expect(reqSnap.data().status).toBe('dead_lettered')
        expect(reqSnap.data().deadLetterReason).toContain('auth error')
        // Auth re-enable was attempted
        expect(mockUpdateUser).toHaveBeenCalledWith('uid-fail', { disabled: false })
      })
    },
  )

  itif(available)(
    'throws and dead-letters when Auth re-enable fails after erasure failure',
    async () => {
      await env!.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore() as any
        const { getAuth } = await import('firebase-admin/auth')
        const { getStorage } = await import('firebase-admin/storage')
        await seedApprovedRequest(db, 'req-dual-fail', 'uid-dual-fail')
        mockDeleteUser.mockRejectedValueOnce(new Error('auth error'))
        mockUpdateUser.mockRejectedValueOnce(new Error('re-enable failed'))

        await expect(
          erasureSweepCore({ db, auth: getAuth(), storage: getStorage() }),
        ).rejects.toThrow('re-enable failed')

        const reqSnap = await db.collection('erasure_requests').doc('req-dual-fail').get()
        expect(reqSnap.data().status).toBe('dead_lettered')
        expect(reqSnap.data().deadLetterReason).toContain('auth error')
        expect(reqSnap.data().deadLetterReason).toContain('re-enable failed')
        // Auth re-enable was attempted
        expect(mockUpdateUser).toHaveBeenCalledWith('uid-dual-fail', { disabled: false })
      })
    },
  )

  itif(available)('re-claims stale executing record (>30min) with new sweepRunId', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      const { getAuth } = await import('firebase-admin/auth')
      const { getStorage } = await import('firebase-admin/storage')
      const staleAt = Date.now() - 31 * 60 * 1000
      await db
        .collection('erasure_requests')
        .doc('req-stale')
        .set({
          citizenUid: 'uid-stale',
          status: 'executing',
          legalHold: false,
          sweepRunId: 'old-run-id',
          executionStartedAt: staleAt,
          requestedAt: staleAt - 1000,
        })
      await db
        .collection('erasure_active')
        .doc('uid-stale')
        .set({ citizenUid: 'uid-stale', createdAt: staleAt })

      const result = await erasureSweepCore({ db, auth: getAuth(), storage: getStorage() })
      expect(result.processed).toBe(1)

      const reqSnap = await db.collection('erasure_requests').doc('req-stale').get()
      expect(reqSnap.data().sweepRunId).not.toBe('old-run-id')
      expect(reqSnap.data().status).toBe('completed')
    })
  })

  // Gap 4: claim_lost_race throw path
  itif(available)('throws claim_lost_race when record is no longer eligible', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      const { getAuth } = await import('firebase-admin/auth')
      const { getStorage } = await import('firebase-admin/storage')
      await seedApprovedRequest(db, 'req-race', 'uid-race')

      const baseNow = Date.now()
      // Make the record stale for the query (31 min ago)
      await db
        .collection('erasure_requests')
        .doc('req-race')
        .update({
          status: 'executing',
          executionStartedAt: baseNow - 31 * 60 * 1000,
        })

      // Simulate TOCTOU race: record is stale at query time but no longer stale
      // inside the transaction (now() returns a smaller value).
      let callCount = 0
      const mockNow = () => {
        callCount++
        // Call 1: staleSnap threshold (record is stale)
        // Calls 2+: transaction time (record is no longer stale → claim_lost_race)
        return callCount === 1 ? baseNow : baseNow - 2 * 60 * 1000
      }

      await expect(
        erasureSweepCore({ db, auth: getAuth(), storage: getStorage(), now: mockNow }),
      ).rejects.toThrow('claim_lost_race')
    })
  })

  // Gap 5: deadLettered count on failure
  itif(available)('dead-letters a request when deleteUser fails', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      const { getAuth } = await import('firebase-admin/auth')
      const { getStorage } = await import('firebase-admin/storage')
      await seedApprovedRequest(db, 'req-dead', 'uid-dead')
      mockDeleteUser.mockRejectedValueOnce(new Error('auth delete failed'))

      const result = await erasureSweepCore({ db, auth: getAuth(), storage: getStorage() })
      expect(result.deadLettered).toBe(1)
      expect(result.processed).toBe(0)

      const reqSnap = await db.collection('erasure_requests').doc('req-dead').get()
      expect(reqSnap.data().status).toBe('dead_lettered')
      expect(reqSnap.data().deadLetterReason).toContain('auth delete failed')
    })
  })
})
