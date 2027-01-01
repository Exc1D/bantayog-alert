import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { seedDispatch, seedReportAtStatus } from '../../../__tests__/helpers/seed-factories.js'

vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))
const sendFcmToResponder = vi.hoisted(() => vi.fn())
vi.mock('../../ops/fcm-send.js', () => ({ sendFcmToResponder }))
import { pushHelpComing, updateHelpComing } from '../help-coming.js'

const PROJECT = 'help-coming-test'
const guarded = await guardInitTestEnvironment(
  { projectId: PROJECT, firestore: { host: 'localhost', port: 8081 } },
  'help-coming',
)
const run = it.runIf(guarded.available)
const db = adminTestDb(PROJECT)
const ASKED = 1_000_000

let reportId = ''
beforeEach(async () => {
  sendFcmToResponder.mockReset()
  await guarded.env?.clearFirestore()
  reportId = (await seedReportAtStatus(db, 'on_scene', { municipalityId: 'daet' })).reportId
  await db.collection('agencies').doc('bfp').set({ shortCode: 'BFP', displayName: 'Fire' })
})
afterAll(async () => {
  await guarded.env?.cleanup()
})

type Status = NonNullable<Parameters<typeof seedDispatch>[1]['status']>
async function team(uid: string, status: Status, more: Record<string, unknown> = {}) {
  const { dispatchId } = await seedDispatch(db, {
    ...{ reportId, responderUid: uid, municipalityId: 'daet', status },
  })
  await set(dispatchId, more)
  return dispatchId
}
const set = (id: string, more: Record<string, unknown>) =>
  db.collection('dispatches').doc(id).set(more, { merge: true })
const helpOf = async (id: string) =>
  (await db.collection('dispatches').doc(id).get()).data()?.help as unknown
const update = (now = ASKED + 500) => updateHelpComing(db, { reportId, now })
const SENT = { dispatchedAt: ASKED + 100, assignedTo: { uid: 'r2', agencyId: 'bfp' } }

describe('a team that asked for more help', () => {
  run('reads who was called, who is coming and who is there', async () => {
    const asker = await team('r1', 'on_scene', { backupRequestedAt: ASKED })
    const helper = await team('r2', 'pending', SENT)
    await update()
    expect(await helpOf(asker)).toEqual({ state: 'called', who: ['BFP'], at: ASKED + 500 })
    await set(helper, { status: 'en_route' })
    await update()
    expect(await helpOf(asker)).toMatchObject({ state: 'coming' })
    await set(helper, { status: 'on_scene' })
    await update()
    expect(await helpOf(asker)).toMatchObject({ state: 'there' })
    expect(await helpOf(helper)).toBeUndefined()
  })

  run('is never left waiting for a team that said no', async () => {
    const asker = await team('r1', 'on_scene', { backupRequestedAt: ASKED })
    const helper = await team('r2', 'pending', SENT)
    await update()
    await set(helper, { status: 'declined' })
    await update()
    expect(await helpOf(asker)).toMatchObject({ state: 'cannot_come', who: ['BFP'] })
  })

  run('is not told that help is coming when it was sent before they asked', async () => {
    const asker = await team('r1', 'on_scene', { backupRequestedAt: ASKED })
    await team('r2', 'en_route', { ...SENT, dispatchedAt: ASKED - 100 })
    expect(await update()).toEqual([])
    expect(await helpOf(asker)).toBeUndefined()
  })

  run('hears nothing twice, and a new ask starts from nothing', async () => {
    const asker = await team('r1', 'on_scene', { backupRequestedAt: ASKED })
    await team('r2', 'accepted', SENT)
    expect(await update()).toHaveLength(1)
    expect(await update(ASKED + 900)).toEqual([])
    await set(asker, { backupRequestedAt: ASKED + 1_000 })
    expect(await update(ASKED + 1_100)).toEqual([])
  })

  run('and a team that did not ask is left alone', async () => {
    const other = await team('r1', 'on_scene')
    await team('r2', 'accepted', SENT)
    expect(await update()).toEqual([])
    expect(await helpOf(other)).toBeUndefined()
  })
})

describe('the alert', () => {
  const told = { who: ['BFP'], dispatchId: 'd1', reportId: 'x', uid: 'r1' }
  it('comes when somebody said yes, and when nobody can come', async () => {
    await pushHelpComing([{ ...told, state: 'coming' }])
    await pushHelpComing([{ ...told, state: 'cannot_come' }])
    const titles = sendFcmToResponder.mock.calls.map(
      ([alert]) => (alert as { title: string }).title,
    )
    expect(titles).toEqual(['More help is coming', 'The other team cannot come'])
  })
  it('stays away for everything else: their hands are full', async () => {
    await pushHelpComing([
      { ...told, state: 'called' },
      { ...told, state: 'there' },
    ])
    expect(sendFcmToResponder).not.toHaveBeenCalled()
  })
})
