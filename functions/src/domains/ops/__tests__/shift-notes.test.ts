import { beforeEach, expect, it } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { officeSeenCore } from '../office-seen.js'
import { shiftNoteCore } from '../shift-notes.js'

const db = adminTestDb('shift-notes-test')
const NOW = Date.now()
const DAY = 24 * 60 * 60_000
const ana = { uid: 'ana', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const ben = { ...ana, uid: 'ben' }
const labo = { uid: 'lia', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
const fire = {
  uid: 'fina',
  claims: { role: 'agency_admin', agencyId: 'bfp', municipalityId: 'daet' },
}
const province = { uid: 'pia', claims: { role: 'provincial_superadmin' } }

type Actor = Parameters<typeof shiftNoteCore>[1]['actor']
const leave = (actor: Actor, words: string, at = NOW, idempotencyKey = crypto.randomUUID()) =>
  shiftNoteCore(db, {
    ...{ kind: 'leave', words, idempotencyKey },
    ...{ actor, now: Timestamp.fromMillis(at) },
  })
const gotIt = (actor: Actor, noteId: string) =>
  shiftNoteCore(db, {
    ...{ kind: 'got_it', noteId, idempotencyKey: crypto.randomUUID() },
    ...{ actor, now: Timestamp.fromMillis(NOW + 1000) },
  })
const seenBy = async (actor: Actor, at = NOW) =>
  (await officeSeenCore(db, { actor, now: Timestamp.fromMillis(at) })).notes

beforeEach(async () => {
  const names = await db.listCollections()
  await Promise.all(names.map((one) => db.recursiveDelete(one)))
  await db.doc('users/ana').set({ displayName: 'Ana Reyes' })
  await db.doc('users/ben').set({ displayName: 'Ben Cruz' })
})

it('waits for the next shift of the same office, and for nobody else', async () => {
  await leave(ana, 'The boat in Mercedes is broken.')
  expect(await seenBy(ben)).toMatchObject([
    { by: 'Ana Reyes', words: 'The boat in Mercedes is broken.', readBy: [] },
  ])
  // The fire office in Daet is another office than the town of Daet.
  for (const other of [labo, fire, province]) expect(await seenBy(other)).toEqual([])
})

it('tells who has read it, once for each person', async () => {
  const { notes } = await leave(ana, 'Call the school at 6.')
  const id = String(notes[0]?.id)
  await gotIt(ben, id)
  const after = await gotIt(ben, id)
  expect(after.notes[0]?.readBy).toEqual([{ uid: 'ben', name: 'Ben Cruz', at: NOW + 1000 }])
})

it('is left once, however often it was sent', async () => {
  const key = crypto.randomUUID()
  await leave(ana, 'One', NOW, key)
  expect((await leave(ana, 'One', NOW, key)).notes).toHaveLength(1)
})

it('is gone after a week, and there are never more than twenty', async () => {
  await leave(ana, 'Old', NOW - 8 * DAY)
  expect(await seenBy(ben)).toEqual([])
  for (let i = 0; i < 21; i++) await leave(ana, `Note ${String(i)}`, NOW + i)
  const notes = (await seenBy(ben)) ?? []
  expect(notes).toHaveLength(20)
  expect(notes[0]?.words).toBe('Note 20')
  // It took longer on its way, and is not the newest.
  expect((await leave(ana, 'Late', NOW + 5)).notes[0]?.words).toBe('Note 20')
})
