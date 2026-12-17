import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import type { MediaBucket } from '../attach.js'
import { sweepOrphanedMediaCore } from '../orphan-sweep.js'

const itif = (condition: boolean) => (condition ? it : it.skip)

const PERMISSIVE_RULES =
  'rules_version="2";\nservice cloud.firestore { match /{d=**} { allow read,write:if true; }}'

const { env, available } = await guardInitTestEnvironment(
  {
    projectId: 'demo-orphan-media',
    firestore: { rules: PERMISSIVE_RULES, host: '127.0.0.1', port: 8081 },
  },
  'orphan-media',
)

afterAll(async () => {
  await env?.cleanup()
})

const NOW = 1_800_000_000_000
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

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

function photoHalf(uploadId: string, ownerUid: string, strippedAt: number) {
  return {
    bucket: 'b',
    storagePath: `staged/${ownerUid}/${uploadId}`,
    ownerUid,
    mimeType: 'image/jpeg',
    strippedAt,
  }
}

function reportHalf(reportId: string, reporterUid: string, claimedAt: number) {
  return { reportId, municipalityId: 'daet', reporterUid, claimedAt }
}

describe('sweepOrphanedMediaCore', () => {
  let db: Firestore
  let objects: Map<string, string>

  beforeEach(async () => {
    if (!env) return
    await env.clearFirestore()
    objects = new Map()
  })

  // The rules-testing client closes when withSecurityRulesDisabled returns.
  const dbTest = (name: string, body: () => Promise<void>) => {
    itif(available)(name, () =>
      env!.withSecurityRulesDisabled(async (ctx) => {
        db = ctx.firestore() as unknown as Firestore
        await body()
      }),
    )
  }

  async function sweep() {
    return sweepOrphanedMediaCore({ db, bucketFor: () => fakeBucket(objects), now: () => NOW })
  }

  async function exists(uploadId: string): Promise<boolean> {
    return (await db.collection('pending_media').doc(uploadId).get()).exists
  }

  dbTest('deletes a week-old photo that never joined a report', async () => {
    await db
      .collection('pending_media')
      .doc('lonely')
      .set(photoHalf('lonely', 'uid-a', NOW - 8 * DAY))
    objects.set('staged/uid-a/lonely', 'jpeg')

    const result = await sweep()

    expect(result.deleted).toBe(1)
    expect(await exists('lonely')).toBe(false)
    expect(objects.has('staged/uid-a/lonely')).toBe(false)
  })

  dbTest('leaves a recent photo waiting for its report', async () => {
    await db
      .collection('pending_media')
      .doc('fresh')
      .set(photoHalf('fresh', 'uid-a', NOW - 2 * DAY))
    objects.set('staged/uid-a/fresh', 'jpeg')

    await sweep()

    expect(await exists('fresh')).toBe(true)
    expect(objects.has('staged/uid-a/fresh')).toBe(true)
  })

  dbTest('deletes a week-old photo someone else named in their report', async () => {
    await db
      .collection('pending_media')
      .doc('stolen')
      .set({
        ...photoHalf('stolen', 'uid-owner', NOW - 8 * DAY),
        ...reportHalf('report-x', 'uid-thief', NOW - 8 * DAY),
      })
    objects.set('staged/uid-owner/stolen', 'jpeg')

    await sweep()

    expect(await exists('stolen')).toBe(false)
    expect(objects.has('staged/uid-owner/stolen')).toBe(false)
    expect(objects.has('report_media/daet/report-x/stolen')).toBe(false)
  })

  dbTest('retries an attach that got stuck with both halves in', async () => {
    await db
      .collection('pending_media')
      .doc('stuck')
      .set({
        ...photoHalf('stuck', 'uid-a', NOW - 3 * HOUR),
        ...reportHalf('report-1', 'uid-a', NOW - 3 * HOUR),
      })
    objects.set('staged/uid-a/stuck', 'jpeg')

    const result = await sweep()

    expect(result.attached).toBe(1)
    expect(objects.get('report_media/daet/report-1/stuck')).toBe('jpeg')
    const media = await db
      .collection('reports')
      .doc('report-1')
      .collection('media')
      .doc('stuck')
      .get()
    expect(media.exists).toBe(true)
    expect(await exists('stuck')).toBe(false)
  })

  dbTest('gives up on a photo the report named a month ago', async () => {
    await db
      .collection('pending_media')
      .doc('never-came')
      .set(reportHalf('report-2', 'uid-a', NOW - 31 * DAY))
    await db
      .collection('pending_media')
      .doc('still-coming')
      .set(reportHalf('report-3', 'uid-a', NOW - 5 * DAY))

    await sweep()

    expect(await exists('never-came')).toBe(false)
    // The citizen app keeps retrying a photo while the phone is offline
    expect(await exists('still-coming')).toBe(true)
  })
})
