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
import { askNearbyCore, type Ask } from '../ask-nearby.js'
import { teamPhotoCore } from '../team-photo.js'
import { forgetTeamPhotos } from '../team-photo-store.js'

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
const askOf = async (uid: string) => (await read(`responders/${uid}`))?.ask as Ask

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

type AskDeps = Parameters<typeof askNearbyCore>[1]
const ask = (
  actor: AskDeps['actor'],
  question: AskDeps['question'] = { ready: 'see' },
  responderUid = 'cora',
) => askNearbyCore(db, { ...key(), actor, responderUid, reportId: 'r1', question })
const answer = (uid: string, askId: string, text: string, more = {}) =>
  answerAskCore(db, { ...key(), actor: { uid }, askId, text, saidAt: NOW, ...more })

describe('asking somebody who is free and near', () => {
  it('says what and where, and never what the caller wrote', async () => {
    const { askId, hasRung } = await ask(daet)
    expect(hasRung).toBe(true)
    expect(await askOf('cora')).toMatchObject({
      ...{ id: askId, ready: 'see', kind: 'yes_no', byUid: 'ana', reportId: 'r1' },
    })
    expect((await askOf('cora')).about).toEqual({
      ...{ reportType: 'flood', severity: 'high', municipalityLabel: 'Daet' },
      ...{ barangayId: 'Bagasbas', location: { lat: 14.1, lng: 122.9 }, pin: 'exact' },
    })
    expect(sendFcmToResponder).toHaveBeenCalledWith(
      expect.objectContaining({
        ...{ uid: 'cora', data: { kind: 'ask', dispatchId: '', askId } },
        title: 'A question. You are not being sent',
        body: 'Can you see it from where you are? Flood in Bagasbas, Daet',
      }),
    )
  })

  it.each([
    ['another town', labo],
    ['another agency', fire],
  ])('is not for %s', async (_, actor) => {
    await expect(ask(actor)).rejects.toThrow('Not one of yours')
  })

  it('is not about an incident of another town', async () => {
    await db.doc(JOB).update({ status: 'resolved' })
    await expect(ask(labo, undefined, 'ben')).rejects.toThrow('Not your incident')
  })

  it('never disturbs a team on a job, nor people who are off duty', async () => {
    await expect(ask(province, undefined, 'ben')).rejects.toThrow('on a job now')
    await db.doc('responders/cora').update({ availabilityStatus: 'off_duty' })
    await expect(ask(daet)).rejects.toThrow('not on duty')
    expect(sendFcmToResponder).not.toHaveBeenCalled()
  })

  it('says so when the phone did not ring', async () => {
    sendFcmToResponder.mockResolvedValue({ warnings: ['fcm_no_token'] })
    await expect(ask(daet)).resolves.toMatchObject({ hasRung: false })
    expect(await askOf('cora')).toMatchObject({ noRing: true })
  })

  it('does not say it of a newer question', async () => {
    sendFcmToResponder.mockImplementationOnce(async () => {
      await ask(daet, { ready: 'water' })
      return { warnings: ['fcm_no_token'] }
    })
    await ask(daet)
    expect(await askOf('cora')).toMatchObject({ ready: 'water' })
    expect((await askOf('cora')).noRing).toBeUndefined()
  })
})

describe('the answer', () => {
  it('stands with the question, and in the history with a name', async () => {
    const { askId } = await ask(daet, { words: 'Is the gate open?' })
    await answer('cora', askId, 'Yes')
    expect((await askOf('cora')).answer).toMatchObject({ text: 'Yes', at: NOW })
    const { lines } = await incidentHistoryCore(db, { reportId: 'r1', actor: daet, ...key() })
    expect(lines.map(({ what, team, reason }) => [what, team, reason])).toContainEqual([
      ...['near_answered', 'Cora Diaz', 'Is the gate open? Yes'],
    ])
  })

  it('stays when the same person is asked again', async () => {
    const { askId } = await ask(daet)
    await answer('cora', askId, 'Yes')
    await ask(daet, { ready: 'road' })
    await ask(daet, { ready: 'water' })
    const { askedBefore } = (await read('responders/cora')) as { askedBefore: Ask[] }
    // Nothing came back on the second one, so there is nothing to keep.
    expect(askedBefore).toEqual([expect.objectContaining({ id: askId, reportId: 'r1' })])
    expect(askedBefore[0]?.answer).toMatchObject({ text: 'Yes' })
  })

  it('never answers a newer question, and is not lost either', async () => {
    const first = await ask(daet)
    await ask(daet, { ready: 'water' })
    await answer('cora', first.askId, 'No')
    expect((await askOf('cora')).answer).toBeUndefined()
    const { lines } = await incidentHistoryCore(db, { reportId: 'r1', actor: daet, ...key() })
    expect(lines.filter(({ what }) => what === 'near_answered')).toHaveLength(1)
  })

  it('that was tapped last counts, in whatever order they arrive', async () => {
    const { askId } = await ask(daet)
    await answer('cora', askId, 'No')
    await answer('cora', askId, 'Yes', { saidAt: NOW - 60_000 })
    expect((await askOf('cora')).answer).toMatchObject({ text: 'No' })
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
    const { askId } = await ask(daet, { ready: 'photo' })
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
