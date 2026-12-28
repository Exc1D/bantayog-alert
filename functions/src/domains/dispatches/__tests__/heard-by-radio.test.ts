import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'

vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))
const sendFcmToCitizen = vi.hoisted(() => vi.fn())
vi.mock('../../ops/fcm-send.js', () => ({ sendFcmToCitizen, sendFcmToResponder: vi.fn() }))

import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { incidentHistoryCore } from '../../reports/incident-history.js'
import { heardByRadioCore } from '../heard-by-radio.js'

const db = adminTestDb('heard-by-radio-test')
const NOW = Date.now()
const JOB = 'dispatches/r1_ben'

const daet = { uid: 'ana', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const labo = { uid: 'lito', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
const province = { uid: 'pia', claims: { role: 'provincial_superadmin' } }
const fire = { uid: 'fina', claims: { role: 'agency_admin', agencyId: 'bfp' } }
const police = { uid: 'pol', claims: { role: 'agency_admin', agencyId: 'pnp' } }

const read = async (path: string) => (await db.doc(path).get()).data()

/** Ben of the fire service was sent to a flood in Daet, and has not answered yet. */
beforeEach(async () => {
  sendFcmToCitizen.mockReset().mockResolvedValue({ warnings: [] })
  const names = await db.listCollections()
  await Promise.all(names.map((one) => db.recursiveDelete(one)))
  await db.doc('reports/r1').set({
    ...{ municipalityId: 'daet', status: 'assigned', reportType: 'flood', submittedAt: NOW },
    currentDispatchId: 'r1_ben',
  })
  await db.doc(JOB).set({
    ...{ reportId: 'r1', status: 'pending', municipalityId: 'daet', dispatchedAt: NOW },
    ...{ acknowledgementDeadlineAt: NOW + 180_000 },
    assignedTo: { uid: 'ben', agencyId: 'bfp', municipalityId: 'daet' },
  })
  await db.doc('responders/ben').set({ displayName: 'Ben Cruz', municipalityId: 'daet' })
  await db.doc('users/ana').set({ displayName: 'Ana Reyes', role: 'municipal_admin' })
})

type Deps = Parameters<typeof heardByRadioCore>[1]
let tick = 0
const hear = (heard: Deps['heard'], actor: Deps['actor'] = daet) =>
  heardByRadioCore(db, {
    ...{ dispatchId: 'r1_ben', heard, actor, idempotencyKey: crypto.randomUUID() },
    now: Timestamp.fromMillis(NOW + ++tick * 1000),
  })
const history = async () =>
  (await incidentHistoryCore(db, { reportId: 'r1', actor: daet, now: Timestamp.now() })).lines

describe('what the office hears by radio', () => {
  it('counts like a tap: also "we are here" from a team that never touched the phone', async () => {
    await hear({ step: 'on_scene' })
    expect(await read(JOB)).toMatchObject({ status: 'on_scene' })
    expect((await read(JOB))?.acceptedAt).toBe((await read(JOB))?.onSceneAt)
    expect(await read('reports/r1')).toMatchObject({ status: 'on_scene' })
    expect(await history()).toContainEqual(
      expect.objectContaining({
        ...{ what: 'on_scene', team: 'Ben Cruz', who: 'Ana Reyes', byRadio: true },
      }),
    )
  })

  it('never takes a team back, and never says no to what is known already', async () => {
    await hear({ step: 'on_scene' })
    await expect(hear({ step: 'en_route' })).resolves.toEqual({ status: 'on_scene' })
    expect(await read(JOB)).toMatchObject({ status: 'on_scene' })
    expect((await history()).filter(({ byRadio }) => byRadio)).toHaveLength(1)
  })

  it('ends the job, and the citizen hears how', async () => {
    await hear({ step: 'resolved', summary: 'Everyone is out' })
    expect(await read(JOB)).toMatchObject({
      ...{ status: 'resolved', resolutionSummary: 'Everyone is out' },
    })
    expect(await read('reports/r1')).toMatchObject({ status: 'resolved' })
    expect(sendFcmToCitizen).toHaveBeenCalledWith(
      expect.objectContaining({ reportId: 'r1', body: 'Resolution: Everyone is out' }),
    )
  })

  it('stands with the team as their words, and nobody has to call them about it', async () => {
    await hear({ text: 'The road is blocked' })
    const job = await read(JOB)
    expect(job).toMatchObject({
      ...{ status: 'pending', says: { text: 'The road is blocked', byRadio: true } },
    })
    expect(job?.told).toBeUndefined()
    expect(await history()).toContainEqual(
      expect.objectContaining({
        ...{ what: 'team_says', reason: 'The road is blocked', who: 'Ana Reyes', byRadio: true },
      }),
    )
  })

  it('asks for more help like the phone does, once they are going', async () => {
    await expect(hear({ needs: 'Ambulance' })).rejects.toThrow('not said yes')
    await hear({ step: 'accepted' })
    await hear({ needs: 'Ambulance' })
    expect(await read(JOB)).toMatchObject({ backupReason: 'Ambulance', helpOpen: true })
    expect(await history()).toContainEqual(
      expect.objectContaining({ what: 'backup_requested', reason: 'Ambulance', byRadio: true }),
    )
  })

  it('can be written by whoever manages the team', async () => {
    for (const actor of [fire, province]) {
      await expect(hear({ text: 'We need a boat' }, actor)).resolves.toBeDefined()
    }
    for (const actor of [labo, police]) {
      await expect(hear({ step: 'accepted' }, actor)).rejects.toThrow('Not your team')
    }
  })

  it('does not bring back a team that was stopped, or an incident that is closed', async () => {
    await db.doc('reports/r1').update({ status: 'closed' })
    await expect(hear({ step: 'accepted' })).rejects.toThrow('This incident is closed')
    await db.doc(JOB).update({ status: 'cancelled' })
    await expect(hear({ step: 'accepted' })).rejects.toThrow('no longer on this job')
  })
})
