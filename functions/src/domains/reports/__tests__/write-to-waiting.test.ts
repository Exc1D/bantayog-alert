import { beforeEach, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { talkOf, unreadOf } from '@bantayog/shared-validators'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'

const sendFcmToCitizen = vi.hoisted(() => vi.fn())
vi.mock('../../ops/fcm-send.js', () => ({ sendFcmToCitizen }))

import { answered } from '../asked-all.js'
import { theySaidCore } from '../they-said.js'
import { writeToWaitingCore } from '../write-to-waiting.js'

const db = adminTestDb('write-to-waiting-test')
const START = Date.now()
const daet = { uid: 'dina', claims: { role: 'municipal_admin', municipalityId: 'daet' } }

type Deps = Parameters<typeof writeToWaitingCore>[1]
const write = (say: Deps['say'], more: Partial<Deps> = {}) =>
  writeToWaitingCore(db, {
    ...{ townId: 'daet', say, actor: daet, idempotencyKey: crypto.randomUUID() },
    now: Timestamp.fromMillis(START),
    ...more,
  })

async function report(id: string, more: object = {}, known: object = {}) {
  await Promise.all([
    db
      .collection('reports')
      .doc(id)
      .set({
        ...{ municipalityId: 'daet', status: 'verified', reporterRole: 'citizen' },
        reportType: 'flood',
        ...{ barangayId: 'Lag-on', ...more },
      }),
    db
      .collection('report_private')
      .doc(id)
      .set({
        ...{ municipalityId: 'daet', reporterUid: `of-${id}`, publicTrackingRef: `ref-${id}` },
        ...known,
      }),
    db
      .collection('report_lookup')
      .doc('ref-' + id)
      .set({ reportId: id }),
  ])
}
const known = async (id: string) =>
  (await db.collection('report_private').doc(id).get()).data() ?? {}
const wordsIn = async (id: string) => talkOf((await known(id)).talk).map(({ words }) => words)
const rang = () =>
  sendFcmToCitizen.mock.calls.map(([to]) => (to as { reportId: string }).reportId).sort()

beforeEach(async () => {
  sendFcmToCitizen.mockReset().mockResolvedValue({ warnings: [] })
  await Promise.all(
    ['reports', 'report_private', 'report_lookup', 'dispatches'].map((name) =>
      db.recursiveDelete(db.collection(name)),
    ),
  )
})

it('reaches everybody who has no team, and nobody else', async () => {
  await Promise.all([
    report('waits'),
    report('joined', { status: 'merged_as_duplicate', mergedInto: 'waits' }),
    report('helped', { status: 'assigned' }),
    report('refused', { status: 'assigned' }),
    report('over', { status: 'closed' }),
    report('labo', { municipalityId: 'labo' }),
    report('called', {}, { takenBy: 'dina' }),
    db.collection('dispatches').doc('d1').set({ reportId: 'helped', status: 'pending' }),
    db.collection('dispatches').doc('d2').set({ reportId: 'refused', status: 'declined' }),
  ])
  expect(await write(null)).toEqual({
    ...{ people: 3, silent: 0, missed: 0, called: ['called'] },
    groups: [{ types: ['flood'], people: 3 }],
  })
  expect(rang()).toEqual([])
  const before = (await db.doc('reports/waits').get()).data()

  await write({ ready: 'listed' })
  expect(rang()).toEqual(['joined', 'refused', 'waits'])
  expect(await wordsIn('waits')).toEqual([expect.stringContaining('We have your report')])
  for (const id of ['helped', 'over', 'labo', 'called']) expect(await wordsIn(id)).toEqual([])
  // It is no answer, and nothing counts as handled.
  expect((await db.doc('reports/waits').get()).data()).toEqual(before)
  expect((await db.doc('report_lookup/ref-waits').get()).data()).toHaveProperty('officeWroteAt')
})

it('asks who still needs help, and every incident shows who has not answered', async () => {
  const old = { question: 'old', at: 1, is: 'no' }
  await Promise.all([
    report('fire', { reportType: 'fire', askedAll: { fire: old } }),
    report('joined', { status: 'merged_as_duplicate', mergedInto: 'fire' }),
    report('called', {}, { takenBy: 'dina' }),
  ])
  expect(await write({ ready: 'needed' })).toMatchObject({ people: 2, called: ['called'] })
  const [message] = talkOf((await known('fire')).talk)
  expect(message).toMatchObject({ ready: 'needed', kind: 'yes_no', toAll: true })
  const asked = async (id: string) =>
    (await db.collection('reports').doc(id).get()).data()?.askedAll as unknown
  const waiting = expect.objectContaining({ question: message?.id, is: 'waiting' }) as unknown
  expect(await asked('fire')).toEqual({ fire: waiting, joined: waiting })
  // They reported by phone call, so nobody can read the question there.
  expect(await asked('called')).toMatchObject({ called: { is: 'called' } })
})

it('does not count as having read what somebody wrote', async () => {
  const cry = { id: 'c', from: 'citizen', words: 'She cannot breathe', kind: 'words' }
  await report('waits', {}, { talk: [{ ...cry, at: START - 5000 }] })
  await write({ words: 'The boat is back at noon.' })
  const { talk, officeSeenAt } = await known('waits')
  expect(officeSeenAt).toBeUndefined()
  expect(unreadOf(talkOf(talk)).map(({ words }) => words)).toEqual(['She cannot breathe'])
})

it('rings one person once, and only who was missed when it is tried again', async () => {
  const ana = { reporterUid: 'ana' }
  await Promise.all([report('a1', {}, ana), report('a2', {}, ana), report('b')])
  await db.doc('report_lookup/ref-b').delete()
  const idempotencyKey = crypto.randomUUID()
  const say = { ready: 'worse' } as const
  expect(await write(say, { idempotencyKey })).toMatchObject({ people: 2, missed: 1 })
  expect(rang()).toHaveLength(1)
  await db.doc('report_lookup/ref-b').set({ reportId: 'b' })
  expect(await write(say, { idempotencyKey })).toMatchObject({ people: 2, missed: 0 })
  expect(rang()).toEqual([expect.stringMatching(/^a/), 'b'])
  expect(await wordsIn('a1')).toHaveLength(1)
})

it('can be for one barangay, and says whose phone did not ring', async () => {
  sendFcmToCitizen.mockResolvedValue({ warnings: ['fcm_no_token'] })
  await Promise.all([report('here'), report('there', { barangayId: 'Bagasbas' })])
  expect(await write({ words: 'Wait.' }, { barangay: 'Lag-on' })).toMatchObject({
    ...{ people: 1, silent: 1 },
  })
  expect(talkOf((await known('here')).talk)).toMatchObject([{ noRing: true, toAll: true }])
  expect(await wordsIn('there')).toEqual([])
})

it('never tells somebody to stay inside with a fire, a flood or an attacker', async () => {
  await Promise.all([
    report('fire', { reportType: 'fire' }),
    report('flood'),
    report('beaten', { reportType: 'security' }),
    report('wind', { reportType: 'typhoon' }),
    report('both1', { reportType: 'typhoon' }, { reporterUid: 'ana' }),
    report('both2', { reportType: 'fire' }, { reporterUid: 'ana' }),
  ])
  const { people, groups } = await write({ ready: 'inside' })
  expect(people).toBe(1)
  expect(groups).toContainEqual({ types: ['fire', 'typhoon'], people: 1 })
  expect(rang()).toEqual(['wind'])
  for (const id of ['fire', 'flood', 'beaten', 'both1', 'both2'])
    expect(await wordsIn(id)).toEqual([])

  expect(await write({ ready: 'listed' })).toMatchObject({ people: 5 })
  expect(await wordsIn('fire')).toHaveLength(1)
})

it('is refused for another town', async () => {
  await expect(write({ words: 'Wait.' }, { townId: 'labo' })).rejects.toThrow(/municipality/)
})

it('keeps what they say on the phone, and a later tap counts again', async () => {
  await Promise.all([
    report('fire'),
    report('joined', { status: 'merged_as_duplicate', mergedInto: 'fire' }),
  ])
  const call = (
    reportId: string,
    said: 'yes' | 'no' | 'no_pick_up' | 'undo',
    at: number,
    actor = daet,
  ) =>
    theySaidCore(db, {
      ...{ reportId, said, actor, now: Timestamp.fromMillis(at) },
      idempotencyKey: crypto.randomUUID(),
    })
  const asked = async () =>
    (await db.collection('reports').doc('fire').get()).data()?.askedAll as Record<string, object>
  // The office calls first. Nobody has to write to everybody before.
  await call('fire', 'no', START)
  expect(await asked()).toMatchObject({
    fire: { is: 'no', byPhone: true, before: { is: 'not_asked' } },
    joined: { is: 'not_asked' },
  })
  await call('fire', 'no_pick_up', START)
  expect((await asked()).fire).toEqual({
    ...{ question: '', is: 'not_asked', at: START, noPickUpAt: START },
    last: expect.objectContaining({ is: 'no' }) as object,
  })
  await call('fire', 'yes', START)
  await call('fire', 'no_pick_up', START)
  expect((await asked()).fire).toMatchObject({ is: 'yes', noPickUpAt: START })
  // One button back, and not further: they said that they need help.
  await call('fire', 'undo', START)
  await call('fire', 'undo', START)
  expect((await asked()).fire).toEqual({
    ...{ question: '', is: 'yes', at: START, byPhone: true },
    before: { question: '', is: 'not_asked', at: START, noPickUpAt: START },
  })
  await write({ ready: 'needed' })
  await call('joined', 'no_pick_up', START + 1000)
  expect((await asked()).joined).toMatchObject({ is: 'waiting', noPickUpAt: START + 1000 })
  await call('joined', 'no', START + 2000)
  const { question } = (await asked()).joined as { question: string }
  expect((await asked()).joined).toMatchObject({
    ...{ question, is: 'no', at: START + 2000, byPhone: true },
    before: { question, is: 'waiting', at: START, noPickUpAt: START + 1000 },
  })
  expect((await asked()).fire).toMatchObject({ is: 'waiting' })
  const tap = { id: 't', from: 'citizen', words: 'Yes', kind: 'words', at: START + 3000 } as const
  const tapped = answered(
    { askedAll: await asked() },
    {
      ...{ reportId: 'joined', talk: talkOf((await known('joined')).talk) },
      message: { ...tap, answers: question },
    },
  )
  expect(tapped).toEqual({ 'askedAll.joined': { question, is: 'yes', at: START + 3000 } })
  const events = await db.collection('report_events').where('reportId', '==', 'fire').get()
  expect(new Set(events.docs.map((one) => one.get('eventType') as string))).toEqual(
    new Set(['did_not_pick_up', 'said_no_help', 'said_needs_help', 'said_by_mistake']),
  )
})
