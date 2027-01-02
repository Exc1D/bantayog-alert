import { randomUUID } from 'node:crypto'
import { Timestamp } from 'firebase-admin/firestore'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const send = vi.hoisted(() => vi.fn(() => Promise.resolve('id')))
vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ send }) }))

import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { changeAlertCore } from '../change-alert.js'

const db = adminTestDb('change-alert-test')
const daet = { uid: 'dina', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const NOW = 1_800_000_000_000
const SENT = NOW - 60_000
const LATER = NOW + 60 * 60_000
const ref = db.collection('alerts').doc('a1')
const read = async () => (await ref.get()).data()

const seed = (more: Record<string, unknown> = {}) =>
  ref.set({
    ...{ hazardType: 'flood', message: 'Go up.', affectedMunicipalityIds: ['daet'] },
    ...{ visibility: 'public', declaredAt: SENT, publishedAt: SENT, effectiveUntil: NOW + 1 },
    ...more,
  })

type Change = Parameters<typeof changeAlertCore>[1]
const change = (more: Partial<Change> = {}) =>
  changeAlertCore(db, {
    ...{ alertId: 'a1', message: 'Leave now.', barangays: ['Lag-on'] },
    ...{ startsAt: null, endsAt: LATER },
    ...{ tellAgain: true, seenAt: SENT, idempotencyKey: randomUUID() },
    ...{ actor: daet, now: Timestamp.fromMillis(NOW) },
    ...more,
  })

beforeEach(async () => {
  send.mockClear()
  vi.stubEnv('FUNCTIONS_EMULATOR', 'false')
  const logs = await db.collection('audit_events').get()
  await Promise.all(logs.docs.map((doc) => doc.ref.delete()))
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('changing a warning', () => {
  it('shows it as new and rings once, also when it is sent twice', async () => {
    await seed()
    const idempotencyKey = randomUUID()
    await change({ idempotencyKey })
    await change({ idempotencyKey })

    expect(await read()).toMatchObject({
      ...{ message: 'Leave now.', affectedBarangayIds: ['Lag-on'], effectiveUntil: LATER },
      ...{ declaredAt: SENT, publishedAt: NOW, changedAt: NOW },
    })
    // Once in each language.
    expect(send).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        notification: {
          title: 'Changed. Flood warning: only Lag-on (Daet)',
          // Who only reads this must know until when.
          body: expect.stringMatching(/^Leave now\. Until \w+, .+\.$/) as unknown,
        },
      }),
    )
    const logs = await db.collection('audit_events').get()
    expect(logs.docs.map((doc) => doc.data())).toEqual([
      expect.objectContaining({
        ...{ eventType: 'warning_changed', actor: 'dina', municipalityId: 'daet' },
        before: { message: 'Go up.', barangays: [], startsAt: null, endsAt: NOW + 1 },
      }),
    ])
  })

  it('says when no phone rang', async () => {
    await seed()
    send.mockRejectedValueOnce(new Error('no line'))
    expect(await change({})).toMatchObject({ rang: false })
    expect(await read()).toMatchObject({ message: 'Leave now.' })
  })

  it('always gets a new version, and loses the words of an old app', async () => {
    await seed({ body: 'Go up.', updatedAt: NOW, affectedBarangayIds: ['Lag-on'] })
    await change({ seenAt: NOW, tellAgain: false, endsAt: NOW + 1 })
    expect(await read()).toMatchObject({ updatedAt: NOW + 1 })
    expect(await read()).not.toHaveProperty('body')
  })

  it('corrects a spelling mistake without waking anybody', async () => {
    await seed({ affectedBarangayIds: ['Lag-on'] })
    await change({ tellAgain: false, endsAt: NOW + 1 })
    const after = await read()
    expect(after).toMatchObject({ message: 'Leave now.', publishedAt: SENT })
    expect(after).not.toHaveProperty('changedAt')
    expect(send).not.toHaveBeenCalled()
  })

  it('can be for the whole town again, without an end', async () => {
    await seed({ affectedBarangayIds: ['Lag-on'], effectiveFrom: SENT })
    await change({ barangays: [], endsAt: null })
    const after = await read()
    for (const gone of ['affectedBarangayIds', 'effectiveFrom', 'effectiveUntil']) {
      expect(after).not.toHaveProperty(gone)
    }
  })

  it.each([
    ['a whole town that nobody is told about', {}, { tellAgain: false, barangays: ['Lag-on'] }],
    ['another end that nobody is told about', {}, { tellAgain: false, barangays: [] }],
    ['an end before the start', {}, { startsAt: LATER + 1 }],
    ['one that somebody else just changed', { updatedAt: SENT + 1 }, {}],
    [
      'one for several towns, which is the province’s',
      { affectedMunicipalityIds: ['daet', 'labo'] },
      {},
    ],
    ['one without a town, which is for everybody', { affectedMunicipalityIds: [] }, {}],
    ['one that is over', { endedAt: SENT }, {}],
    ['one that is hidden', { visibility: 'internal' }, {}],
    ['an end that has passed', {}, { endsAt: NOW }],
  ])('refuses %s', async (_, stored, sent) => {
    await seed(stored)
    await expect(change(sent)).rejects.toThrow()
    expect(await read()).toMatchObject({ message: 'Go up.' })
    expect(send).not.toHaveBeenCalled()
  })
})
