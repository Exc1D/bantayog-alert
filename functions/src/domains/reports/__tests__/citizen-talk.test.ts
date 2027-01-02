import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { talkOf } from '@bantayog/shared-validators'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'

const sendFcmToCitizen = vi.hoisted(() => vi.fn())
vi.mock('../../ops/fcm-send.js', () => ({ sendFcmToCitizen }))

import { writeToCitizenCore, writeToOfficeCore } from '../citizen-talk.js'
import { incidentHistoryCore } from '../incident-history.js'
import { requestLookupImpl } from '../request-lookup.js'
import { hashSecret } from '../report-secret.js'

const db = adminTestDb('citizen-talk-test')
const START = Date.now()
let tick = 0
const later = (ms = 1000) => START + (tick += ms)
const daet = { uid: 'dina', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const labo = { uid: 'lito', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
const key = { publicRef: 'abcd1234', secret: 'only-on-the-phone' }

type Say = Parameters<typeof writeToCitizenCore>[1]['say']
const office = (say: Say, actor = daet, readUpTo = START + tick) =>
  writeToCitizenCore(db, {
    ...{ reportId: 'r1', say, actor, readUpTo, idempotencyKey: crypto.randomUUID() },
    now: Timestamp.fromMillis(later()),
  })
const citizen = (
  words: string,
  more: { id?: string; isSolved?: boolean; answers?: string; wait?: number } = {},
) => {
  const { wait, ...rest } = more
  return writeToOfficeCore(db, {
    ...{ ...key, id: crypto.randomUUID(), words, now: later(wait) },
    ...rest,
  })
}
const report = async (id = 'r1') => (await db.collection('reports').doc(id).get()).data()
const talk = async () => talkOf((await db.doc('report_private/r1').get()).data()?.talk)

beforeEach(async () => {
  sendFcmToCitizen.mockReset().mockResolvedValue({ warnings: [] })
  await Promise.all([
    db.doc('reports/r1').set({
      ...{ municipalityId: 'daet', municipalityLabel: 'Daet', status: 'verified' },
      reporterRole: 'citizen',
    }),
    db.doc('report_private/r1').set({
      ...{ municipalityId: 'daet', reporterUid: 'ana', publicTrackingRef: key.publicRef },
    }),
    db
      .collection('report_lookup')
      .doc(key.publicRef)
      .set({
        ...{ reportId: 'r1', tokenHash: hashSecret(key.secret), expiresAt: START + 9e9 },
      }),
  ])
})

describe('the office and the person who reported', () => {
  it('ask, answer, and stop waiting when the office has read it', async () => {
    await office({ ready: 'hurt' })
    expect(sendFcmToCitizen).toHaveBeenCalledWith(
      expect.objectContaining({
        words: {
          en: { title: 'A question about your report', body: 'Is anybody hurt?' },
          fil: { title: 'May tanong kami sa report mo', body: 'May nasaktan ba?' },
        },
      }),
    )
    await citizen('Yes')
    expect((await report())?.citizen).toMatchObject({ waits: true })
    expect((await talk()).map(({ words }) => words)).toEqual(['Is anybody hurt?', 'Yes'])

    await office(null)
    expect(await report()).not.toHaveProperty('citizen')
    expect(await talk()).toHaveLength(2)
  })

  /** As writeToWaiting does it. */
  const askAll = async (id = 'all') => {
    const at = later()
    const known = (await db.doc('report_private/r1').get()).data()?.talk as object[] | undefined
    const question = { id, from: 'office', at, kind: 'yes_no', ready: 'needed', toAll: true }
    await db
      .doc('report_private/r1')
      .update({ talk: [...(known ?? []), { ...question, words: 'Do you still need help there?' }] })
    await db.doc('reports/r1').update({ 'askedAll.r1': { question: id, at, is: 'waiting' } })
  }
  const says = async () =>
    ((await report())?.askedAll as Record<string, { is: string }> | undefined)?.r1?.is

  it('count what people tap on a question to everybody, without a word to read', async () => {
    await askAll()
    await citizen('No', { answers: 'all' })
    expect(await report()).not.toHaveProperty('citizen')
    expect(await says()).toBe('no')
    // "No", and then this: nobody may go on thinking that they need no help.
    await citizen('It came back, water at the chest')
    expect((await report())?.citizen).toMatchObject({ waits: true, from: ['r1'] })
    expect(await says()).toBe('wrote')
  })

  it('never take "I am not safe" for "we need no help", however late it gets here', async () => {
    await office({ ready: 'safe' })
    const [safe] = await talk()
    await askAll()
    await citizen('No', { answers: safe?.id ?? '' })
    expect((await report())?.citizen).toMatchObject({ waits: true })
    expect(await says()).toBe('wrote')
    // An old app does not say which question it answers. Then somebody has to read it.
    await askAll('again')
    await citizen('No')
    expect(await says()).toBe('wrote')
  })

  it('clear an old answer with a new question, and take "I do not know" for what it is', async () => {
    await askAll()
    await citizen('No', { answers: 'all' })
    await askAll('again')
    await citizen('No', { answers: 'all' })
    expect(await says()).toBe('waiting')
    await citizen("I don't know", { answers: 'again' })
    expect(await says()).toBe('unknown')
  })

  it('stop waiting after a call too, and the history says who called', async () => {
    await citizen('The water is rising')
    await db.recursiveDelete(db.collection('report_events'))
    await office('called')
    expect(await report()).not.toHaveProperty('citizen')
    expect(await talk()).toHaveLength(1)
    const events = (await db.collection('report_events').get()).docs.map((one) => one.data())
    expect(events).toMatchObject([{ eventType: 'citizen_called', reportId: 'r1', actor: daet.uid }])
  })

  it('tell the citizen what was written, but not who wrote it or if a phone rang', async () => {
    sendFcmToCitizen.mockResolvedValue({ warnings: ['fcm_no_token'] })
    expect(await office({ words: 'A team is near.', needsAnswer: false })).toEqual({
      hasRung: false,
    })
    expect((await talk())[0]).toMatchObject({ kind: 'tell', noRing: true })

    const seen = await requestLookupImpl({ db, data: { ...key, includeHistory: true } })
    expect(seen.talk).toMatchObject([
      { from: 'office', words: 'A team is near.', office: 'Daet MDRRMO' },
    ])
    expect(seen.talk?.[0]).not.toHaveProperty('noRing')
    expect(JSON.stringify(seen)).not.toContain('dina')
    expect(seen.officeSeenAt).toBeGreaterThan(0)
    const lookup = (await db.collection('report_lookup').doc(key.publicRef).get()).data()
    expect(lookup).toMatchObject({ officeWroteAt: seen.officeSeenAt })
  })

  it('write once when the office presses again after an error', async () => {
    sendFcmToCitizen.mockRejectedValueOnce(new Error('unavailable'))
    const press = {
      ...{ reportId: 'r1', say: { ready: 'hurt' as const }, actor: daet, readUpTo: 0 },
      idempotencyKey: crypto.randomUUID(),
    }
    const now = Timestamp.fromMillis(later())
    await expect(writeToCitizenCore(db, { ...press, now })).rejects.toThrow('unavailable')
    await writeToCitizenCore(db, { ...press, now: Timestamp.fromMillis(later(10 * 60_000)) })
    expect(await talk()).toHaveLength(1)
  })

  it('each have a moment of their own, in the order they were written', async () => {
    const now = later()
    const say = (words: string) =>
      writeToOfficeCore(db, { ...key, id: crypto.randomUUID(), words, now })
    expect((await say('One')).at).toBeLessThan((await say('Two')).at)
    expect((await talk()).map(({ words }) => words)).toEqual(['One', 'Two'])
  })

  it('stand in the history of the incident with who wrote it', async () => {
    await office({ ready: 'hurt' })
    await citizen('Yes')
    const history = (actor: typeof daet) =>
      incidentHistoryCore(db, {
        ...{ reportId: 'r1', actor, now: Timestamp.fromMillis(later()) },
      })
    const { lines } = await history(daet)
    expect(lines.filter(({ what }) => what.endsWith('_wrote'))).toMatchObject([
      { what: 'office_wrote', reason: 'Is anybody hurt?' },
      { what: 'citizen_wrote', reason: 'Yes' },
    ])
  })

  it('never write the same words twice when the phone tries again', async () => {
    const id = crypto.randomUUID()
    await citizen('The water is at the door', { id })
    await citizen('The water is at the door', { id })
    expect(await talk()).toHaveLength(1)
  })

  it('ring the office again only after a while', async () => {
    await citizen('Hello?')
    const first = (await report())?.citizen as { since: number }
    await citizen('Hello??')
    expect((await report())?.citizen).toEqual(first)
    await citizen('Water is rising', { wait: 6 * 60_000 })
    expect(((await report())?.citizen as { since: number }).since).toBeGreaterThan(first.since)
  })

  it('stop somebody who keeps writing, until the office has read it', async () => {
    for (let i = 0; i < 10; i++) await citizen(`Message ${String(i)}`)
    await expect(citizen('One more')).rejects.toThrow('has not read it')
    await office(null)
    await citizen('Thank you')
    expect(await talk()).toHaveLength(11)
  })

  it('keep waiting for words that came while the office read the ones before', async () => {
    const { at } = await citizen('The water is at the door')
    await citizen('Now it is inside')
    await office(null, daet, at)
    expect((await report())?.citizen).toMatchObject({ waits: true })
    expect((await db.doc('report_private/r1').get()).data()?.officeSeenAt).toBe(at)
  })

  it('wait on one incident for each person whose report was joined', async () => {
    await db.doc('reports/main').set({
      ...{ municipalityId: 'daet', status: 'assigned' },
      citizen: { waits: true, since: START, from: ['main'] },
    })
    await db.doc('reports/r1').update({ status: 'merged_as_duplicate', mergedInto: 'main' })
    await citizen('There are two of us here')
    await office(null)
    expect((await report('main'))?.citizen).toMatchObject({ waits: true, from: ['main'] })
  })

  it('show a joined report with the incident it belongs to', async () => {
    await db.doc('reports/main').set({ municipalityId: 'daet', status: 'assigned' })
    await db.doc('reports/r1').update({ status: 'merged_as_duplicate', mergedInto: 'main' })
    await citizen('There are two of us here')
    expect((await report('main'))?.citizen).toMatchObject({ waits: true })
    expect(await report()).not.toHaveProperty('citizen')
    await office({ ready: 'wait' })
    expect(await report('main')).not.toHaveProperty('citizen')
  })
})

describe('is the problem solved?', () => {
  it('tells the office at once when it is not', async () => {
    await db.doc('reports/r1').update({ status: 'closed' })
    await citizen('The road is still blocked', { isSolved: false })
    expect((await report())?.citizen).toMatchObject({ waits: true, notSolved: ['r1'] })
    expect((await talk())[0]?.isSolved).toBe(false)
    await citizen('Please hurry')
    expect((await report())?.citizen).toMatchObject({ notSolved: ['r1'] })
    await citizen('It is solved', { isSolved: true })
    expect(await report()).not.toHaveProperty('citizen')
  })

  it('can still be said by somebody who wrote too much', async () => {
    for (let i = 0; i < 10; i++) await citizen(`Message ${String(i)}`)
    await db.doc('reports/r1').update({ status: 'closed' })
    await citizen('No, not yet', { isSolved: false })
    expect((await report())?.citizen).toMatchObject({ notSolved: ['r1'] })
  })

  it('does not ring for good news', async () => {
    await db.doc('reports/r1').update({ status: 'resolved' })
    await citizen('It is solved', { isSolved: true })
    expect(await report()).not.toHaveProperty('citizen')
  })

  it('is no question while the office works on it', async () => {
    await expect(citizen('It is solved', { isSolved: true })).rejects.toThrow('still working')
  })
})

describe('who may write', () => {
  it('is not somebody without the secret of the report', async () => {
    await expect(
      writeToOfficeCore(db, {
        ...{ ...key, secret: 'guess', id: crypto.randomUUID(), words: 'Hi', now: later() },
      }),
    ).rejects.toThrow('Secret mismatch')
  })

  it('is not the office of another town', async () => {
    await expect(office({ ready: 'hurt' }, labo)).rejects.toThrow('not in your municipality')
  })

  it('is nobody when the office wrote the report down, or the person was forgotten', async () => {
    await db.doc('report_private/r1').update({ takenBy: 'dina' })
    await expect(office({ ready: 'hurt' })).rejects.toThrow('did not report with the app')
    await db.doc('reports/r1').update({ submittedBy: 'citizen_deleted' })
    await expect(citizen('Hi')).rejects.toThrow('not found')
  })

  it('is nobody after the citizen took the report back', async () => {
    await db.doc('reports/r1').update({ status: 'cancelled' })
    await expect(citizen('Hi')).rejects.toThrow('took this report back')
    await expect(office({ ready: 'hurt' })).rejects.toThrow('took this report back')
  })
})
