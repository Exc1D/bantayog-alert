import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'

vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))
const sendFcmToResponder = vi.hoisted(() => vi.fn())
vi.mock('../../ops/fcm-send.js', () => ({ sendFcmToResponder }))

import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { attachPendingMediaCore, type MediaBucket } from '../../media/attach.js'
import { incidentHistoryCore } from '../../reports/incident-history.js'
import { openSosOf } from '../../dispatches/team-event.js'
import { teamSaysCore } from '../../dispatches/team-says.js'
import { answerAskCore } from '../answer-ask.js'
import { askTeamCore, type Ask } from '../ask-team.js'
import { forgetTeamPhotos, teamPhotoCore } from '../team-photo.js'

const db = adminTestDb('asks-test')
const NOW = Date.now()
const JOB = 'dispatches/r1_ben'
const PHOTO = '11111111-1111-4111-8111-111111111111'

const daet = { uid: 'ana', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const labo = { uid: 'lito', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
const province = { uid: 'pia', claims: { role: 'provincial_superadmin' } }
const fire = { uid: 'fina', claims: { role: 'agency_admin', agencyId: 'bfp' } }
const police = { uid: 'pol', claims: { role: 'agency_admin', agencyId: 'pnp' } }

let tick = 0
const key = () => ({
  idempotencyKey: crypto.randomUUID(),
  now: Timestamp.fromMillis(NOW + ++tick * 1000),
})
const read = async (path: string) => (await db.doc(path).get()).data()
const askOf = async (path: string) => (await read(path))?.ask as Ask

/** Ben of the fire service in Labo is on a job in Daet. Cora of Daet is free. */
beforeEach(async () => {
  sendFcmToResponder.mockReset().mockResolvedValue({ warnings: [] })
  const names = await db.listCollections()
  await Promise.all(names.map((one) => db.recursiveDelete(one)))
  const report = { municipalityId: 'daet', municipalityLabel: 'Daet', barangayId: 'Bagasbas' }
  await db.doc('reports/r1').set({
    ...{ ...report, status: 'en_route', reportType: 'flood', severity: 'high', submittedAt: NOW },
    ...{ publicLocation: { lat: 14.1, lng: 122.9 }, description: 'Lola Ising is on the roof' },
  })
  await db.doc('report_ops/r1').set({ municipalityId: 'daet', nearestLandmark: 'Blue gate' })
  await db.doc(JOB).set({
    ...{ reportId: 'r1', status: 'en_route', municipalityId: 'daet', dispatchedAt: NOW },
    assignedTo: { uid: 'ben', agencyId: 'bfp', municipalityId: 'labo' },
  })
  const free = { isActive: true, availabilityStatus: 'available' }
  await db.doc('responders/ben').set({
    ...{ ...free, displayName: 'Ben Cruz', agencyId: 'bfp', municipalityId: 'labo' },
  })
  await db.doc('responders/cora').set({
    ...{ ...free, displayName: 'Cora Diaz', agencyId: 'mdrrmo', municipalityId: 'daet' },
  })
})

type AskDeps = Parameters<typeof askTeamCore>[1]
const ask = (
  actor: AskDeps['actor'],
  to: AskDeps['to'] = { dispatchId: 'r1_ben' },
  question: AskDeps['question'] = { ready: 'road' },
) => askTeamCore(db, { ...key(), actor, to, question })
const answer = (uid: string, askId: string, text: string, more = {}) =>
  answerAskCore(db, { ...key(), actor: { uid }, askId, text, saidAt: NOW, ...more })

describe('asking a team on a job', () => {
  it('puts the question on the job and rings with the question itself', async () => {
    const { askId, hasRung } = await ask(daet)
    expect(hasRung).toBe(true)
    expect(await askOf(JOB)).toMatchObject({
      ...{ id: askId, ready: 'road', kind: 'yes_no', words: 'Is the road open?', byUid: 'ana' },
    })
    expect(sendFcmToResponder).toHaveBeenCalledWith(
      expect.objectContaining({
        ...{ uid: 'ben', body: 'Is the road open?' },
        fil: { title: 'May tanong ang opisina', body: 'Madadaanan ba ang kalsada?' },
        data: { kind: 'ask', dispatchId: 'r1_ben', askId },
      }),
    )
  })

  it.each([
    ['their own agency', fire],
    ['the town of the incident', daet],
    ['the province', province],
  ])('is for %s', async (_, actor) => {
    await expect(ask(actor)).resolves.toMatchObject({ hasRung: true })
  })

  it('is not for another agency', async () => {
    await expect(ask(police)).rejects.toThrow('Not your team')
    expect(await askOf(JOB)).toBeUndefined()
  })

  it('stops when the job is over', async () => {
    await db.doc(JOB).update({ status: 'resolved' })
    await expect(ask(daet)).rejects.toThrow('no longer on this job')
  })

  it('says so when the phone did not ring', async () => {
    sendFcmToResponder.mockResolvedValue({ warnings: ['fcm_no_token'] })
    await expect(ask(daet)).resolves.toMatchObject({ hasRung: false })
  })
})

describe('asking somebody who is free', () => {
  const cora = { responderUid: 'cora', reportId: 'r1' }

  it('says what and where, and never what the caller wrote', async () => {
    await ask(daet, cora, { ready: 'see' })
    const { about } = await askOf('responders/cora')
    expect(about).toEqual({
      ...{ reportType: 'flood', severity: 'high', municipalityLabel: 'Daet' },
      ...{ barangayId: 'Bagasbas', location: { lat: 14.1, lng: 122.9 }, pin: 'exact' },
    })
    expect(sendFcmToResponder).toHaveBeenCalledWith(
      expect.objectContaining({
        body: 'Can you see it from where you are? Flood in Bagasbas, Daet',
      }),
    )
  })

  it.each([
    ['another town', labo, 'Not one of yours'],
    ['another agency', fire, 'Not one of yours'],
  ])('is not for %s', async (_, actor, why) => {
    await expect(ask(actor, cora)).rejects.toThrow(why)
  })

  it('is not about an incident of another town', async () => {
    await db.doc(JOB).update({ status: 'resolved' })
    await expect(ask(labo, { responderUid: 'ben', reportId: 'r1' })).rejects.toThrow(
      'Not your incident',
    )
  })

  it('leaves people alone who are off duty, or on a job', async () => {
    await expect(ask(fire, { responderUid: 'ben' })).rejects.toThrow('on a job now')
    await db.doc('responders/cora').update({ availabilityStatus: 'off_duty' })
    await expect(ask(daet, cora)).rejects.toThrow('not on duty')
  })

  it('can be about nothing in particular, but then there is no photo', async () => {
    await ask(daet, { responderUid: 'cora' }, { words: 'Close the gate', kind: 'task' })
    expect(await askOf('responders/cora')).toMatchObject({ kind: 'task', reportId: null })
    await expect(ask(daet, { responderUid: 'cora' }, { ready: 'photo' })).rejects.toThrow(
      'belongs to an incident',
    )
  })
})

describe('the answer', () => {
  it('stands with the question, and in the history with a name', async () => {
    const { askId } = await ask(daet)
    await answer('ben', askId, 'No', { dispatchId: 'r1_ben' })
    expect((await askOf(JOB)).answer).toMatchObject({ text: 'No', at: NOW })

    const near = await ask(daet, { responderUid: 'cora', reportId: 'r1' }, { ready: 'see' })
    await answer('cora', near.askId, 'Yes')
    expect((await askOf('responders/cora')).answer).toMatchObject({ text: 'Yes' })

    const { lines } = await incidentHistoryCore(db, { reportId: 'r1', actor: daet, ...key() })
    const said = lines.map(({ what, team, reason }) => [what, team, reason])
    expect(said).toContainEqual(['team_answered', 'Ben Cruz', 'Is the road open? No'])
    expect(said).toContainEqual([
      ...['near_answered', 'Cora Diaz', 'Can you see it from where you are? Yes'],
    ])
  })

  it('never answers a newer question, and is not lost either', async () => {
    const first = await ask(daet)
    await ask(daet, undefined, { ready: 'water' })
    await answer('ben', first.askId, 'No', { dispatchId: 'r1_ben' })
    expect((await askOf(JOB)).answer).toBeUndefined()
    const { lines } = await incidentHistoryCore(db, { reportId: 'r1', actor: daet, ...key() })
    expect(lines.filter(({ what }) => what === 'team_answered')).toHaveLength(1)
  })

  it('of a task goes from "we are doing it" to "done", in whatever order they arrive', async () => {
    const { askId } = await ask(daet, undefined, { words: 'Close the road', kind: 'task' })
    await answer('ben', askId, 'Done', { dispatchId: 'r1_ben', saidAt: NOW - 1 })
    await answer('ben', askId, 'We are doing it', { dispatchId: 'r1_ben', saidAt: NOW - 60_000 })
    expect((await askOf(JOB)).answer).toMatchObject({ text: 'Done' })
  })

  it('can only come from the person who was asked', async () => {
    const { askId } = await ask(daet)
    await expect(answer('cora', askId, 'Yes', { dispatchId: 'r1_ben' })).rejects.toThrow(
      'Not assigned',
    )
  })
})

describe('a photo for the office', () => {
  const files = new Map<string, string>()
  const bucket: MediaBucket = {
    file: (name) => ({
      copy: (to) => Promise.resolve(files.set(to, files.get(name) ?? '')),
      exists: () => Promise.resolve([files.has(name)]),
      delete: () => Promise.resolve(files.delete(name)),
    }),
  }
  async function lands(ownerUid: string) {
    files.clear()
    files.set('staged/x', 'jpeg')
    await db
      .collection('pending_media')
      .doc(PHOTO)
      .set(
        {
          ...{ uploadId: PHOTO, ownerUid, bucket: 'b', storagePath: 'staged/x' },
          ...{ strippedAt: NOW + 5000, mimeType: 'image/jpeg' },
        },
        { merge: true },
      )
    return attachPendingMediaCore({ db, bucketFor: () => bucket, uploadId: PHOTO })
  }
  const look = (actor: AskDeps['actor']) =>
    teamPhotoCore(
      db,
      { photoId: PHOTO, actor, now: Timestamp.now() },
      { read: (path) => Promise.resolve(Buffer.from(files.get(path) ?? '')) },
    )
  const show = () =>
    teamSaysCore(db, {
      ...key(),
      ...{ actor: { uid: 'ben' }, dispatchId: 'r1_ben', photoUploadId: PHOTO, saidAt: NOW },
    })

  it('lands on the job, and never with the photos of the callers', async () => {
    await show()
    expect(await lands('ben')).toBe('attached')
    expect((await read(JOB))?.photos).toEqual([{ id: PHOTO, reportId: 'r1', at: NOW + 5000 }])
    expect([...files.keys()]).toEqual([`team_media/r1/${PHOTO}`])
    // That list is open to everyone once the report is public.
    expect((await db.collection('reports/r1/media').get()).size).toBe(0)
    // Sent again to the same incident, the job is written new.
    expect(openSosOf(await read(JOB))).toMatchObject({ photos: [{ id: PHOTO }] })
  })

  it('is for their agency and for whoever runs the incident', async () => {
    await show()
    await lands('ben')
    for (const actor of [fire, daet, province]) {
      expect(await look(actor)).toEqual({ mimeType: 'image/jpeg', data: btoa('jpeg') })
    }
    await expect(look(police)).rejects.toThrow('Not your incident')
    await expect(look(labo)).rejects.toThrow('Not your incident')
  })

  it('also comes from somebody who was only asked to look', async () => {
    const near = { responderUid: 'cora', reportId: 'r1' }
    const { askId } = await ask(daet, near, { ready: 'photo' })
    await answer('cora', askId, 'Photo', { photoUploadId: PHOTO })
    await lands('cora')
    expect(await read('responders/cora')).toMatchObject({
      ask: { answer: { hasPhoto: true } },
      photos: [{ id: PHOTO, reportId: 'r1' }],
    })
  })

  it('of somebody else is never taken', async () => {
    await show()
    expect(await lands('cora')).toBe('owner_mismatch')
    expect((await read(JOB))?.photos).toBeUndefined()
  })

  it('is forgotten with the report', async () => {
    await show()
    await lands('ben')
    await forgetTeamPhotos(db, 'r1')
    await expect(look(daet)).rejects.toThrow('Photo not found')
  })
})
