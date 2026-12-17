/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import type { Storage } from 'firebase-admin/storage'
import { guardInitTestEnvironment } from '../src/__tests__/helpers/emulator-guard.js'
import { rerunErasures } from './rerun-erasures.js'

vi.mock('../src/domains/ops/audit-stream.js', () => ({ streamAuditEvent: vi.fn() }))

const itif = (condition: boolean) => (condition ? it : it.skip)

const { env, available } = await guardInitTestEnvironment(
  { projectId: 'rerun-erasures-test', firestore: { host: 'localhost', port: 8081 } },
  'rerun-erasures',
)

afterAll(async () => {
  await env?.cleanup()
})

const NOW = 1_800_000_000_000
const getFiles = vi.fn()
const deleteFile = vi.fn()
const storage = {
  bucket: () => ({
    getFiles,
    file: (path: string) => ({ delete: () => deleteFile(path) as Promise<void> }),
  }),
} as unknown as Storage

beforeEach(async () => {
  getFiles.mockReset().mockResolvedValue([[]])
  deleteFile.mockReset().mockResolvedValue(undefined)
  await env?.clearFirestore()
})

/** What an erasure run before the fix left behind: "completed", nothing erased. */
async function seedHollowErasure(db: any, requestId: string, citizenUid: string) {
  await db
    .collection('erasure_requests')
    .doc(requestId)
    .set({
      citizenUid,
      status: 'completed',
      legalHold: false,
      completedAt: NOW - 30 * 24 * 60 * 60 * 1000,
      checkpoint: 'storage_deleted',
      reportIds: [],
    })
  await db.collection('reports').doc('report-1').set({ municipalityId: 'daet', status: 'new' })
  await db
    .collection('report_private')
    .doc('report-1')
    .set({
      reporterUid: citizenUid,
      municipalityId: 'daet',
      contactPhone: '+639171234567',
      exactLocation: { lat: 14.12, lng: 122.98 },
    })
  await db
    .collection('report_inbox')
    .doc('inbox-1')
    .set({ reporterUid: citizenUid, payload: { contact: { phone: '+639171234567' } } })
}

function run(db: unknown, apply: boolean) {
  return rerunErasures({
    db: db as Firestore,
    storage,
    apply,
    now: () => NOW,
    writeLine: () => undefined,
  })
}

describe('rerunErasures', () => {
  itif(available)('a dry run reports what is left and changes nothing', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      await seedHollowErasure(db, 'req-1', 'uid-gone')

      const summary = await run(db, false)

      expect(summary).toMatchObject({ checked: 1, withLeftovers: 1, erased: 0 })
      expect(summary.requests[0]).toMatchObject({
        requestId: 'req-1',
        leftoverReports: 1,
        leftoverInboxCopies: 1,
      })
      const priv = await db.collection('report_private').doc('report-1').get()
      expect(priv.data().contactPhone).toBe('+639171234567')
      const req = await db.collection('erasure_requests').doc('req-1').get()
      expect(req.data().dataRerunAt).toBeUndefined()
    })
  })

  itif(available)('--apply erases the leftovers once and records it', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      await seedHollowErasure(db, 'req-1', 'uid-gone')

      const summary = await run(db, true)

      expect(summary).toMatchObject({ checked: 1, withLeftovers: 1, erased: 1, failed: 0 })
      const priv = await db.collection('report_private').doc('report-1').get()
      expect(priv.data().contactPhone).toBeNull()
      expect(priv.data().exactLocation).toBeNull()
      expect((await db.collection('report_inbox').doc('inbox-1').get()).exists).toBe(false)
      expect(getFiles).toHaveBeenCalledWith({ prefix: 'report_media/daet/report-1/' })

      const req = (await db.collection('erasure_requests').doc('req-1').get()).data()
      expect(req.status).toBe('completed')
      expect(req.dataRerunAt).toBe(NOW)
      expect(req.dataRerunReportCount).toBe(1)
      expect(req.previousReportIds).toEqual([])
      expect(req.reportIds).toEqual(['report-1'])

      // A second run leaves it alone
      const again = await run(db, true)
      expect(again).toMatchObject({ checked: 0, erased: 0 })
    })
  })

  itif(available)('skips a request under legal hold', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as any
      await seedHollowErasure(db, 'req-held', 'uid-held')
      await db.collection('erasure_requests').doc('req-held').update({ legalHold: true })

      const summary = await run(db, true)

      expect(summary).toMatchObject({ checked: 1, skippedHeld: 1, erased: 0 })
      const priv = await db.collection('report_private').doc('report-1').get()
      expect(priv.data().contactPhone).toBe('+639171234567')
    })
  })
})
