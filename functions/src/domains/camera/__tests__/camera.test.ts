import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'

vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))
const SERVERS = [{ urls: ['stun:here'] }]
vi.mock('../ice-servers.js', () => ({ iceServers: () => Promise.resolve(SERVERS) }))

import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { incidentHistoryCore } from '../../reports/incident-history.js'
import { forgetCameraOf } from '../forget-camera.js'
import { setCameraCore } from '../set-camera.js'
import { showCameraCore } from '../show-camera.js'
import { watchCameraCore } from '../watch-camera.js'

const db = adminTestDb('camera-test')
const NOW = Date.now()
const JOB = 'dispatches/r1_ben'
const JOB_ID = { dispatchId: 'r1_ben' }

const daet = { uid: 'ana', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const labo = { uid: 'lito', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
const fire = { uid: 'fina', claims: { role: 'agency_admin', agencyId: 'bfp' } }

const read = async () => (await db.doc(JOB).get()).data()

beforeEach(async () => {
  const names = await db.listCollections()
  await Promise.all(names.map((one) => db.recursiveDelete(one)))
  await db.doc('reports/r1').set({
    ...{ municipalityId: 'daet', status: 'on_scene', reportType: 'flood', submittedAt: NOW },
  })
  await db.doc(JOB).set({
    ...{ reportId: 'r1', status: 'on_scene', municipalityId: 'daet', dispatchedAt: NOW },
    assignedTo: { uid: 'ben', agencyId: 'bfp', municipalityId: 'daet' },
  })
  await db.doc('responders/ben').set({ displayName: 'Ben Cruz', municipalityId: 'daet' })
  await db.doc('users/ana').set({ displayName: 'Ana Reyes', role: 'municipal_admin' })
})

let tick = 0
const later = () => Timestamp.fromMillis(NOW + ++tick * 1000)
const set = (on: boolean, uid = 'ben') =>
  setCameraCore(db, {
    ...{ ...JOB_ID, on, actor: { uid }, now: later(), idempotencyKey: crypto.randomUUID() },
  })
type Watch = Partial<Parameters<typeof watchCameraCore>[1]>
const watch = (more: Watch = {}) =>
  watchCameraCore(db, { ...JOB_ID, watchId: 'w1', actor: daet, now: later(), ...more })
const offer = (watchId: string, more: Watch = {}) => watch({ watchId, offer: 'offer', ...more })
const show = (watchId: string, uid = 'ben') =>
  showCameraCore(db, {
    ...{ ...JOB_ID, watchId, answer: 'answer', actor: { uid }, now: later() },
  })
const history = async () => {
  const about = { reportId: 'r1', actor: daet, now: Timestamp.now() }
  const { lines } = await incidentHistoryCore(db, about)
  return lines.map(({ what }) => what).filter((what) => what.startsWith('camera'))
}

describe('the camera of a responder', () => {
  it('is turned on by nobody but them, and the office sees that it can look', async () => {
    await expect(watch()).rejects.toThrow('camera is off')
    await expect(set(true, 'eva')).rejects.toThrow('Not assigned')
    await set(true)
    const { camera } = (await read())!
    expect(camera).toEqual({ on: true, at: expect.any(Number) })
    // The phone hears since when, so that it knows its own copy is up to date.
    expect(await set(true)).toEqual(camera)
    expect(await watch()).toEqual({ iceServers: SERVERS })
    expect(await history()).toEqual(['camera_on'])
  })

  it('is looked at only by an office that manages the team', async () => {
    await set(true)
    await expect(watch({ actor: labo })).rejects.toThrow('Not your team')
    await expect(offer('w1', { actor: labo })).rejects.toThrow('Not your team')
    await expect(watch({ actor: fire })).resolves.toEqual({ iceServers: SERVERS })
  })

  it('brings the two together, and writes down once who looked', async () => {
    await set(true)
    await offer('w1')
    expect((await read())?.watch).toEqual({
      w1: { offer: 'offer', iceServers: SERVERS, at: expect.any(Number) },
    })
    await show('w1')
    expect((await read())?.watch).toEqual({ w1: { answer: 'answer', at: expect.any(Number) } })
    // The picture was lost, and the page tries again.
    await offer('w2')
    expect((await history()).filter((what) => what === 'camera_watched')).toHaveLength(1)
  })

  it('keeps no addresses of the phones for longer than it takes', async () => {
    await set(true)
    await offer('w1')
    await offer('w2', { now: Timestamp.fromMillis(NOW + 10 * 60_000) })
    expect(Object.keys((await read())?.watch as object)).toEqual(['w2'])
    await set(false)
    expect(await read()).not.toHaveProperty('watch')
    await expect(watch()).rejects.toThrow('camera is off')
    expect((await history()).sort()).toEqual(['camera_off', 'camera_on', 'camera_watched'])
  })

  it('answers nobody who has gone, and only for its own job', async () => {
    await set(true)
    await offer('w1')
    await expect(show('w1', 'eva')).rejects.toThrow('Not assigned')
    await expect(show('gone')).resolves.toEqual({ status: 'gone' })
    expect(Object.keys((await read())?.watch as object)).toEqual(['w1'])
  })

  it('does not let a phone that was closed answer an old question', async () => {
    await set(true)
    await offer('w1', { now: Timestamp.fromMillis(NOW - 60_000) })
    await expect(show('w1')).resolves.toEqual({ status: 'gone' })
    expect((await read())?.watch).toMatchObject({ w1: { offer: 'offer' } })
  })

  it('is off when the job is over, also if the phone says "on" after that', async () => {
    await set(true)
    await offer('w1')
    await db.doc(JOB).update({ status: 'resolved' })
    await expect(watch()).rejects.toThrow('camera is off')
    await forgetCameraOf(db, 'r1_ben', await read())
    expect(await read()).not.toHaveProperty('camera')
    expect(await read()).not.toHaveProperty('watch')
    await expect(set(true)).resolves.toMatchObject({ on: false })
    expect(await read()).not.toHaveProperty('camera')
  })
})
