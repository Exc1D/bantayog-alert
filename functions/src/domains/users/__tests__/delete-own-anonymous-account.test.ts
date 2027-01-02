import { beforeEach, expect, it, vi } from 'vitest'
import type { Auth } from 'firebase-admin/auth'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'

vi.mock('../../ops/audit-stream.js', () => ({ streamAuditEvent: vi.fn() }))

import { deleteOwnAnonymousAccountCore } from '../delete-own-anonymous-account.js'

const db = adminTestDb('delete-own-anonymous-test')
const deleteUser = vi.fn(() => Promise.resolve())
const updateUser = vi.fn(() => Promise.resolve())
const signIn = (more: object = {}) =>
  ({
    getUser: () => Promise.resolve({ providerData: [], ...more }),
    ...{ deleteUser, updateUser },
  }) as unknown as Auth
const requests = async () =>
  (await db.collection('erasure_requests').get()).docs.map((d) => d.data())

beforeEach(async () => {
  vi.clearAllMocks()
  const names = await db.listCollections()
  await Promise.all(names.map((one) => db.recursiveDelete(one)))
})

it('deletes somebody who never sent anything at once', async () => {
  await db.doc('users/guest').set({ displayName: 'Guest' })
  await db.doc('phones/p1').set({ token: 'phone', uids: ['guest'] })
  expect(await deleteOwnAnonymousAccountCore(db, signIn(), 'guest')).toEqual({ deleted: true })
  expect(deleteUser).toHaveBeenCalledWith('guest')
  expect((await db.doc('users/guest').get()).exists).toBe(false)
  expect((await db.doc('phones/p1').get()).exists).toBe(false)
  expect(await requests()).toEqual([])
})

it.each([
  ['a report', 'report_private/r1', { reporterUid: 'guest', contactPhone: '+639171234567' }],
  ['a report that just came in', 'report_inbox/i1', { reporterUid: 'guest' }],
  ['words that an office stopped', 'moderation_incidents/m1', { uid: 'guest', lastWords: 'x' }],
  ['a post', 'situation_updates/p1', { authorUid: 'guest', body: 'My street' }],
])('asks the office to delete somebody who left %s', async (_, path, doc) => {
  await db.doc(path).set(doc)
  expect(await deleteOwnAnonymousAccountCore(db, signIn(), 'guest')).toEqual({ deleted: false })
  // Without the sign-in nobody would ever find the number again.
  expect(deleteUser).not.toHaveBeenCalled()
  expect(updateUser).toHaveBeenCalledWith('guest', { disabled: true })
  expect(await requests()).toEqual([
    expect.objectContaining({ citizenUid: 'guest', status: 'pending_review' }),
  ])
})

it('gives the same answer when it is asked again after a lost answer', async () => {
  await db.doc('report_private/r1').set({ reporterUid: 'guest' })
  await deleteOwnAnonymousAccountCore(db, signIn(), 'guest')
  expect(await deleteOwnAnonymousAccountCore(db, signIn(), 'guest')).toEqual({ deleted: false })
  expect(await requests()).toHaveLength(1)
})

it('leaves an account with a name to the other way', async () => {
  const named = signIn({ email: 'rosa@example.com' })
  await expect(deleteOwnAnonymousAccountCore(db, named, 'rosa')).rejects.toThrow('Only anonymous')
  expect(deleteUser).not.toHaveBeenCalled()
})
