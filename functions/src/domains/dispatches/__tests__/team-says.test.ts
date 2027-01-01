import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { seedDispatch, seedReportAtStatus } from '../../../__tests__/helpers/seed-factories.js'

vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))
import { teamSaysCore } from '../team-says.js'

const PROJECT = 'team-says-test'
const guarded = await guardInitTestEnvironment(
  { projectId: PROJECT, firestore: { host: 'localhost', port: 8081 } },
  'team-says',
)
const run = it.runIf(guarded.available)
const db = adminTestDb(PROJECT)
const NOW = Date.now()

beforeEach(async () => {
  await guarded.env?.clearFirestore()
})
afterAll(async () => {
  await guarded.env?.cleanup()
})

async function team(status: 'en_route' | 'resolved' | 'cancelled' = 'en_route') {
  const { reportId } = await seedReportAtStatus(db, 'assigned', { municipalityId: 'daet' })
  const { dispatchId } = await seedDispatch(db, {
    ...{ reportId, responderUid: 'r1', municipalityId: 'daet', status },
  })
  return dispatchId
}
const say = (dispatchId: string, text: string, saidAt = NOW, more = {}) =>
  teamSaysCore(db, {
    ...{ dispatchId, text, saidAt, idempotencyKey: crypto.randomUUID() },
    ...{ actor: { uid: 'r1' }, now: Timestamp.fromMillis(NOW), ...more },
  })
const read = async (id: string) => (await db.collection('dispatches').doc(id).get()).data()
const events = async (dispatchId: string) =>
  (await db.collection('dispatch_events').where('dispatchId', '==', dispatchId).get()).docs.map(
    (doc) => doc.data(),
  )

describe('a team tells the office something', () => {
  run('and it stands on the dispatch and in the history', async () => {
    const id = await team()
    await say(id, 'The road is blocked', NOW - 60_000)

    expect((await read(id))?.says).toEqual({
      ...{ text: 'The road is blocked', at: NOW - 60_000, gotAt: NOW },
    })
    // Nothing is over here, so it is found with the running jobs.
    expect(await read(id)).not.toHaveProperty('helpOpen')
    expect(await events(id)).toMatchObject([
      { type: 'team_says', reason: 'The road is blocked', at: NOW - 60_000, actorUid: 'r1' },
    ])
  })

  run('and all of it waits for somebody to react', async () => {
    const id = await team()
    await say(id, 'We cannot find the place')
    await say(id, 'I am safe now')
    await say(id, 'There are more people')
    expect((await read(id))?.told).toEqual({
      ...{ at: NOW, words: ['We cannot find the place', 'There are more people'] },
    })
  })

  run('and is not shown at the old place while they go to the new one', async () => {
    const id = await team()
    await say(id, 'We go to the new place')
    await say(id, 'The road is blocked')
    expect(await read(id)).toMatchObject({ toNewPlace: true })
    await say(id, 'We are at the new place')
    expect(await read(id)).toMatchObject({
      toNewPlace: false,
      told: { words: ['The road is blocked'] },
    })
  })

  run('once, even when the phone sends it twice', async () => {
    const id = await team()
    const more = { idempotencyKey: crypto.randomUUID() }
    await say(id, 'Two people here', NOW, more)
    await say(id, 'Two people here', NOW, more)
    expect(await events(id)).toHaveLength(1)
  })

  run('and an older word that arrives late does not replace a newer one', async () => {
    const id = await team()
    await say(id, 'The road is open again', NOW - 1_000)
    await say(id, 'The road is blocked', NOW - 90_000)
    expect((await read(id))?.says).toMatchObject({ text: 'The road is open again' })
    expect(await events(id)).toHaveLength(2)
  })

  run('and a phone with a wrong clock cannot speak from the future', async () => {
    const id = await team()
    await say(id, 'We are close', NOW + 9_000_000)
    expect((await read(id))?.says).toMatchObject({ at: NOW })
  })

  run('also what they saw before the job was called off under their feet', async () => {
    const id = await team('cancelled')
    await say(id, 'Two people here')
    expect(await events(id)).toMatchObject([{ reason: 'Two people here' }])
    expect(await read(id)).toMatchObject({
      ...{ told: { at: NOW, words: ['Two people here'] }, helpOpen: true },
    })
  })

  run('and opens an incident again that was closed without them', async () => {
    const id = await team('cancelled')
    const report = db.collection('reports').doc(String((await read(id))?.reportId))
    await report.update({ status: 'closed' })
    await say(id, 'I am safe now')
    expect((await report.get()).data()).toMatchObject({ status: 'closed' })
    await say(id, 'Two people here')
    expect((await report.get()).data()).toMatchObject({
      ...{ status: 'reopened', reopenedReason: 'The team told us: Two people here' },
    })
  })

  run('but only on their own job, and not days later', async () => {
    const id = await team()
    await expect(say(id, 'Hello', NOW, { actor: { uid: 'r2' } })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    const later = Timestamp.fromMillis(Date.now() + 13 * 60 * 60 * 1000)
    await expect(say(id, 'Hello', NOW, { now: later })).rejects.toMatchObject({
      code: 'FAILED_PRECONDITION',
    })
  })
})

describe('a team says that it saw the news', () => {
  const saw = (dispatchId: string, sawNewsAt: number) =>
    teamSaysCore(db, {
      ...{ dispatchId, sawNewsAt, saidAt: NOW, idempotencyKey: crypto.randomUUID() },
      ...{ actor: { uid: 'r1' }, now: Timestamp.fromMillis(NOW) },
    })

  run('so nobody has to call them about it, and what they told us stays', async () => {
    const id = await team()
    await say(id, 'Two people here')
    await db
      .collection('dispatches')
      .doc(id)
      .update({ tell: { at: 5, what: ['place'] } })
    await saw(id, 5)
    const dispatch = await read(id)
    expect(dispatch).toMatchObject({ says: { text: 'Two people here' }, sawNewsAt: NOW })
    expect(dispatch).not.toHaveProperty('tell')
    expect((await events(id)).map(({ type }) => type as string).sort()).toEqual([
      'team_saw',
      'team_says',
    ])
  })

  run('but not when more changed in the meantime', async () => {
    const id = await team()
    await db
      .collection('dispatches')
      .doc(id)
      .update({ tell: { at: 9, what: ['trapped'] } })
    await saw(id, 5)
    expect((await read(id))?.tell).toMatchObject({ at: 9 })
  })
})
