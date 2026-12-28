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
const NOW = 1_800_000_000_000

beforeEach(async () => {
  await guarded.env?.clearFirestore()
})
afterAll(async () => {
  await guarded.env?.cleanup()
})

async function team(status: 'en_route' | 'resolved' = 'en_route') {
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

    expect((await read(id))?.says).toEqual({ text: 'The road is blocked', at: NOW - 60_000 })
    expect(await events(id)).toMatchObject([
      { type: 'team_says', reason: 'The road is blocked', at: NOW - 60_000, actorUid: 'r1' },
    ])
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

  run('but only on their own job, and only while it runs', async () => {
    const id = await team()
    await expect(say(id, 'Hello', NOW, { actor: { uid: 'r2' } })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(say(await team('resolved'), 'Hello')).rejects.toMatchObject({
      code: 'FAILED_PRECONDITION',
    })
  })
})
