import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import { attachPendingMediaCore, type MediaBucket } from '../attach.js'

const itif = (condition: boolean) => (condition ? it : it.skip)

const PERMISSIVE_RULES =
  'rules_version="2";\nservice cloud.firestore { match /{d=**} { allow read,write:if true; }}'

const { env, available } = await guardInitTestEnvironment(
  {
    projectId: 'demo-attach-media',
    firestore: { rules: PERMISSIVE_RULES, host: '127.0.0.1', port: 8081 },
  },
  'attach-media',
)

afterAll(async () => {
  await env?.cleanup()
})

/** An in-memory bucket: object name → contents. */
function fakeBucket(objects: Map<string, string>): MediaBucket {
  return {
    file: (name) => ({
      copy: (destination) => {
        const body = objects.get(name)
        if (body === undefined) return Promise.reject(new Error(`No such object: ${name}`))
        objects.set(destination, body)
        return Promise.resolve()
      },
      exists: () => Promise.resolve([objects.has(name)]),
      delete: () => {
        objects.delete(name)
        return Promise.resolve()
      },
    }),
  }
}

const STAGED = 'staged/citizen-1/upload-1'
const FINAL = 'report_media/daet/report-1/upload-1'

const storageHalf = {
  uploadId: 'upload-1',
  ownerUid: 'citizen-1',
  bucket: 'demo-bucket',
  storagePath: STAGED,
  strippedAt: 1700000000000,
  mimeType: 'image/jpeg',
}
const reportHalf = {
  reportId: 'report-1',
  municipalityId: 'daet',
  reporterUid: 'citizen-1',
  claimedAt: 1700000001000,
}

async function withDb(run: (db: Firestore) => Promise<void>): Promise<void> {
  await env!.withSecurityRulesDisabled(async (ctx) => {
    await run(ctx.firestore() as unknown as Firestore)
  })
}

beforeEach(async () => {
  if (!available || !env) return
  await env.clearFirestore()
})

describe('attachPendingMediaCore', () => {
  itif(available)('waits while only the photo has arrived', async () => {
    await withDb(async (db) => {
      await db.collection('pending_media').doc('upload-1').set(storageHalf)
      const objects = new Map([[STAGED, 'jpeg']])
      const outcome = await attachPendingMediaCore({
        db,
        bucketFor: () => fakeBucket(objects),
        uploadId: 'upload-1',
      })
      expect(outcome).toBe('waiting')
      expect(objects.has(STAGED)).toBe(true)
    })
  })

  itif(available)('waits while only the report has arrived', async () => {
    await withDb(async (db) => {
      await db.collection('pending_media').doc('upload-1').set(reportHalf)
      const outcome = await attachPendingMediaCore({
        db,
        bucketFor: () => fakeBucket(new Map()),
        uploadId: 'upload-1',
      })
      expect(outcome).toBe('waiting')
    })
  })

  itif(available)('moves the photo under the report once both halves are in', async () => {
    await withDb(async (db) => {
      await db
        .collection('pending_media')
        .doc('upload-1')
        .set({ ...storageHalf, ...reportHalf })
      const objects = new Map([[STAGED, 'jpeg']])
      const buckets: string[] = []
      const outcome = await attachPendingMediaCore({
        db,
        bucketFor: (name) => {
          buckets.push(name)
          return fakeBucket(objects)
        },
        uploadId: 'upload-1',
        now: () => 1700000002000,
      })

      expect(outcome).toBe('attached')
      expect(buckets).toEqual(['demo-bucket'])
      // Admins can read report_media/{municipality}/…; staged/ is server-only.
      expect([...objects.keys()]).toEqual([FINAL])
      const media = await db
        .collection('reports')
        .doc('report-1')
        .collection('media')
        .doc('upload-1')
        .get()
      expect(media.data()).toEqual({
        uploadId: 'upload-1',
        storagePath: FINAL,
        mimeType: 'image/jpeg',
        strippedAt: 1700000000000,
        addedAt: 1700000002000,
        schemaVersion: 1,
      })
      expect((await db.collection('pending_media').doc('upload-1').get()).exists).toBe(false)
    })
  })

  itif(available)('finishes a retried attach whose photo was already moved', async () => {
    await withDb(async (db) => {
      await db
        .collection('pending_media')
        .doc('upload-1')
        .set({ ...storageHalf, ...reportHalf })
      const objects = new Map([[FINAL, 'jpeg']])
      const outcome = await attachPendingMediaCore({
        db,
        bucketFor: () => fakeBucket(objects),
        uploadId: 'upload-1',
      })
      expect(outcome).toBe('attached')
      const media = await db
        .collection('reports')
        .doc('report-1')
        .collection('media')
        .doc('upload-1')
        .get()
      expect(media.exists).toBe(true)
    })
  })

  itif(available)('does not attach a photo to someone else’s report', async () => {
    await withDb(async (db) => {
      await db
        .collection('pending_media')
        .doc('upload-1')
        .set({ ...storageHalf, ...reportHalf, reporterUid: 'citizen-2' })
      const objects = new Map([[STAGED, 'jpeg']])
      const outcome = await attachPendingMediaCore({
        db,
        bucketFor: () => fakeBucket(objects),
        uploadId: 'upload-1',
      })
      expect(outcome).toBe('owner_mismatch')
      expect([...objects.keys()]).toEqual([STAGED])
      const media = await db.collection('reports').doc('report-1').collection('media').get()
      expect(media.size).toBe(0)
    })
  })

  itif(available)('does nothing once the pending doc is gone', async () => {
    await withDb(async (db) => {
      const outcome = await attachPendingMediaCore({
        db,
        bucketFor: () => fakeBucket(new Map()),
        uploadId: 'upload-1',
      })
      expect(outcome).toBe('gone')
    })
  })
})
