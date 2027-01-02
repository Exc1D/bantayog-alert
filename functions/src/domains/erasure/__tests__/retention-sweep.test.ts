/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { retentionSweepCore } from '../retention-sweep.js'

const mockGetFiles = vi.fn().mockResolvedValue([[]])
const mockDeleteFile = vi.fn().mockResolvedValue(undefined)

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

const guarded = await guardInitTestEnvironment(
  {
    projectId: 'demo-8c-retention',
    firestore: { host: 'localhost', port: 8081 },
  },
  'retention-sweep',
)
const env: RulesTestEnvironment | undefined = guarded.env
const available = guarded.available

const itif = (condition: boolean) => (condition ? it : it.skip)

beforeEach(async () => {
  mockGetFiles.mockResolvedValue([[]])
  if (!env) return
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    for (const col of ['reports', 'report_private', 'report_contacts', 'erasure_requests']) {
      const snap = await db.collection(col).get()
      await Promise.all(snap.docs.map((d) => d.ref.delete()))
    }
  })
})

afterAll(async () => {
  await env?.cleanup()
})

describe('retentionSweepCore', () => {
  itif(available)(
    'anonymizes unverified report older than 1 week and sets retentionHardDeleteEligibleAt',
    async () => {
      await env!.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore() as any
        const { getStorage } = await import('firebase-admin/storage')
        const oldSubmittedAt = Date.now() - 8 * 24 * 60 * 60 * 1000

        await db.collection('reports').doc('r-old').set({
          submittedBy: 'uid-anon',
          verified: false,
          submittedAt: oldSubmittedAt,
          municipalityId: 'daet',
        })
        await db
          .collection('report_private')
          .doc('r-old')
          .set({
            citizenName: 'Test User',
            rawPhone: '+63917',
            contactPhone: '+63917',
            gpsExact: { lat: 14.1, lng: 122.9 },
            addressText: '123 St',
            exactLocation: { lat: 14.123456, lng: 122.987654 },
            reportId: 'r-old',
          })
        await db
          .collection('report_ops')
          .doc('r-old')
          .set({
            reportId: 'r-old',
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
        await db.collection('dispatches').doc('r-old_r1').set({
          reportId: 'r-old',
          status: 'resolved',
          reporterContactPhone: '+639171234567',
        })

        await db.collection('dispatch_contacts').doc('r-old_r1').set({
          reportId: 'r-old',
          responderUid: 'r1',
          phone: '+639171234567',
          words: 'Lola Ana cannot walk',
        })

        await db.collection('team_photos').doc('p1').set({ reportId: 'r-old' })

        const result = await retentionSweepCore({ db, storage: getStorage() })
        expect(result.anonymized).toBe(1)
        // What a responder photographed there can show the same people.
        expect(mockGetFiles).toHaveBeenCalledWith({ prefix: 'team_media/r-old/' })
        // Callers' photos lie in the folder of their town.
        expect(mockGetFiles).toHaveBeenCalledWith({ prefix: 'report_media/daet/r-old/' })
        expect((await db.collection('team_photos').doc('p1').get()).exists).toBe(false)
        const dispatchSnap = await db.collection('dispatches').doc('r-old_r1').get()
        expect(dispatchSnap.data().reporterContactPhone).toBeNull()
        const contactCopy = await db.collection('dispatch_contacts').doc('r-old_r1').get()
        expect(contactCopy.data()).toMatchObject({ phone: null, words: null })
        // Free text and health status go; what the incident record needs stays.
        const opsSnap = await db.collection('report_ops').doc('r-old').get()
        expect(opsSnap.data().triage).toEqual({
          peopleTrapped: true,
          peopleInjured: false,
          locationConfidence: 'exact',
          peopleNeedingHelp: 3,
          peoplePosition: 'roof',
        })

        const privSnap = await db.collection('report_private').doc('r-old').get()
        expect(privSnap.data().citizenName).toBeNull()
        expect(privSnap.data().contactPhone).toBeNull()
        expect(privSnap.data().phonesBefore).toBeNull()
        expect(privSnap.data().exactLocation).toBeNull()

        const reportSnap = await db.collection('reports').doc('r-old').get()
        expect(reportSnap.data().retentionAnonymizedAt).toBeDefined()
        expect(reportSnap.data().retentionHardDeleteEligibleAt).toBeGreaterThan(Date.now())
      })
    },
  )

  itif(available)('skips reports where submittedBy === citizen_deleted', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      const { getStorage } = await import('firebase-admin/storage')
      const oldSubmittedAt = Date.now() - 8 * 24 * 60 * 60 * 1000

      await db.collection('reports').doc('r-erased').set({
        submittedBy: 'citizen_deleted',
        verified: false,
        submittedAt: oldSubmittedAt,
        municipalityId: 'daet',
      })
      const result = await retentionSweepCore({ db, storage: getStorage() })
      expect(result.anonymized).toBe(0)

      const reportSnap = await db.collection('reports').doc('r-erased').get()
      expect(reportSnap.data().retentionAnonymizedAt).toBeUndefined()
    })
  })

  itif(available)('skips reports belonging to citizen with active erasure request', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      const { getStorage } = await import('firebase-admin/storage')
      const oldAt = Date.now() - 8 * 24 * 60 * 60 * 1000

      await db.collection('reports').doc('r-active').set({
        submittedBy: 'uid-active',
        verified: false,
        submittedAt: oldAt,
        municipalityId: 'daet',
      })
      // Seed an active erasure request for this citizen
      await db.collection('erasure_requests').doc('req-active').set({
        citizenUid: 'uid-active',
        status: 'executing',
        requestedAt: oldAt,
      })

      const result = await retentionSweepCore({ db, storage: getStorage() })
      expect(result.anonymized).toBe(0)

      // Verify in-memory check excluded the report
      const reportSnap = await db.collection('reports').doc('r-active').get()
      expect(reportSnap.data().retentionAnonymizedAt).toBeUndefined()
    })
  })

  itif(available)(
    'hard-deletes report when retentionHardDeleteEligibleAt is in the past',
    async () => {
      await env!.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore() as any
        const { getStorage } = await import('firebase-admin/storage')
        const pastEligible = Date.now() - 1000

        await db
          .collection('reports')
          .doc('r-delete')
          .set({
            submittedBy: 'uid-old',
            verified: false,
            submittedAt: Date.now() - 40 * 24 * 60 * 60 * 1000,
            retentionAnonymizedAt: pastEligible - 30 * 24 * 60 * 60 * 1000,
            retentionHardDeleteEligibleAt: pastEligible,
            municipalityId: 'daet',
          })
        await db.collection('report_private').doc('r-delete').set({ reportId: 'r-delete' })
        await db.collection('report_contacts').doc('r-delete').set({ reportId: 'r-delete' })

        const result = await retentionSweepCore({ db, storage: getStorage() })
        expect(result.hardDeleted).toBe(1)

        const reportSnap = await db.collection('reports').doc('r-delete').get()
        expect(reportSnap.exists).toBe(false)

        const privSnap = await db.collection('report_private').doc('r-delete').get()
        expect(privSnap.exists).toBe(false)

        const contactsSnap = await db.collection('report_contacts').doc('r-delete').get()
        expect(contactsSnap.exists).toBe(false)
      })
    },
  )
})
