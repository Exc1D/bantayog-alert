import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { rollCallsOf } from '@bantayog/shared-validators'

vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))
const sendFcmToResponder = vi.hoisted(() => vi.fn())
vi.mock('../../ops/fcm-send.js', () => ({ sendFcmToResponder }))

import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { answerRollCallCore } from '../answer-roll-call.js'
import { ringAgainCore, rollCallCore, settleRollCallCore } from '../roll-call.js'

const db = adminTestDb('roll-call-test')
const NOW = Date.now()
const daet = { uid: 'ana', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const fire = { uid: 'fina', claims: { role: 'agency_admin', agencyId: 'bfp' } }
const province = { uid: 'pia', claims: { role: 'provincial_superadmin' } }

let tick = 0
const key = () => ({
  idempotencyKey: crypto.randomUUID(),
  now: Timestamp.fromMillis(NOW + ++tick * 1000),
})
type Call = Parameters<typeof rollCallCore>[1]
const call = (actor: Call['actor'], more: Partial<Call> = {}) =>
  rollCallCore(db, { ...key(), actor, kind: 'safe', who: 'everyone', words: '', ...more })
const answer = (uid: string, callId: string, text: string, saidAt = NOW + tick * 1000 + 500) =>
  answerRollCallCore(db, { ...key(), actor: { uid }, callId, text, saidAt })
/** "Are you safe?" first, if they were asked. */
const callOf = async (uid: string) =>
  rollCallsOf((await db.collection('responders').doc(uid).get()).data())[0]
const rung = () => sendFcmToResponder.mock.calls.map(([{ uid }]) => uid as string).sort()

/** Ben (fire) and Cora work in Daet, Dan (fire) in Labo. Cora is off duty. Eva is paused. */
beforeEach(async () => {
  sendFcmToResponder.mockReset().mockResolvedValue({ warnings: [] })
  const names = await db.listCollections()
  await Promise.all(names.map((one) => db.recursiveDelete(one)))
  await db
    .doc('agencies/bfp')
    .set({ displayName: 'Bureau of Fire Protection', contactPhone: '0547210000' })
  const people = {
    ben: { agencyId: 'bfp', municipalityId: 'daet', availabilityStatus: 'available' },
    cora: { agencyId: 'mdrrmo', municipalityId: 'daet', availabilityStatus: 'off_duty' },
    dan: { agencyId: 'bfp', municipalityId: 'labo', availabilityStatus: 'available' },
    eva: { agencyId: 'mdrrmo', municipalityId: 'daet', accountStatus: 'suspended' },
  }
  await Promise.all(
    Object.entries(people).map(([uid, person]) =>
      db
        .collection('responders')
        .doc(uid)
        .set({ accountStatus: 'active', ...person }),
    ),
  )
})

describe('asking everybody at once', () => {
  it.each([
    ['a town', daet, ['ben', 'cora']],
    ['an agency', fire, ['ben', 'dan']],
    ['the province', province, ['ben', 'cora', 'dan']],
  ])('rings only the people of %s', async (_, actor, uids) => {
    expect(await call(actor)).toMatchObject({ asked: uids.length, silent: 0 })
    expect(rung()).toEqual(uids)
  })

  it('rings those off duty when it asks who can come', async () => {
    await call(daet, { kind: 'come', who: 'off_duty', words: 'Bring boots.' })
    expect(rung()).toEqual(['cora'])
    expect(sendFcmToResponder).toHaveBeenCalledWith(
      expect.objectContaining({
        ...{ title: 'Daet MDRRMO', body: 'Can you come to work now? Bring boots.' },
        fil: {
          ...{ title: 'Daet MDRRMO', body: 'Makakapasok ka ba sa trabaho ngayon? Bring boots.' },
        },
      }),
    )
  })

  it('can be for one town of the province', async () => {
    await call(province, { townId: 'labo' })
    expect(rung()).toEqual(['dan'])
  })

  it('says the name of the agency', async () => {
    await call(fire)
    expect(await callOf('dan')).toMatchObject({
      ...{ office: 'Bureau of Fire Protection', phone: '0547210000', asked: 2 },
    })
  })

  it('leaves a team on an incident alone', async () => {
    await db.doc('dispatches/d1').set({ status: 'on_scene', assignedTo: { uid: 'ben' } })
    await call(daet)
    expect(rung()).toEqual(['cora'])
  })

  it('says so when there is nobody', async () => {
    await expect(call(province, { townId: 'vinzons' })).rejects.toThrow('Nobody to ask')
  })

  it('knows whose phone did not ring', async () => {
    sendFcmToResponder.mockImplementation(({ uid }: { uid: string }) =>
      Promise.resolve({ warnings: uid === 'cora' ? ['fcm_no_token'] : [] }),
    )
    expect(await call(daet)).toMatchObject({ asked: 2, silent: 1 })
    expect((await callOf('cora'))?.noRing).toBe(true)
    expect((await callOf('ben'))?.noRing).toBeUndefined()
  })

  it('rings again only those who have not answered', async () => {
    const { callId } = await call(daet)
    await answer('ben', callId, 'I am safe')
    sendFcmToResponder.mockClear()
    expect(await ringAgainCore(db, { ...key(), actor: daet, callId })).toMatchObject({ asked: 1 })
    expect(rung()).toEqual(['cora'])
    expect(await callOf('cora')).toMatchObject({ id: callId, rangAt: NOW + tick * 1000 })
  })
})

describe('the answer', () => {
  it('stands on the person, and the newest tap counts in whatever order they arrive', async () => {
    const { callId } = await call(daet)
    await answer('ben', callId, 'I am safe', NOW + 900)
    await answer('ben', callId, 'I need help', NOW + 800)
    expect((await callOf('ben'))?.answer?.text).toBe('I am safe')
  })

  it('to an older question says nothing about the new one', async () => {
    const { callId } = await call(daet, { kind: 'come' })
    await call(daet, { kind: 'come' })
    await answer('ben', callId, "I can't come")
    expect((await callOf('ben'))?.answer).toBeUndefined()
  })

  it('to "Are you safe?" stays open when any office asks something else', async () => {
    const { callId } = await call(daet)
    await call(fire, { kind: 'come' })
    await call(daet, { kind: 'test' })
    expect(await callOf('ben')).toMatchObject({ id: callId, kind: 'safe', asked: 2 })
    expect(await ringAgainCore(db, { ...key(), actor: daet, callId })).toMatchObject({ asked: 2 })
    await answer('ben', callId, 'I am safe')
    expect((await callOf('ben'))?.answer?.text).toBe('I am safe')
  })

  it('"Can you come?" keeps its answers when another office tests the phones', async () => {
    const { callId } = await call(fire, { kind: 'come' })
    await answer('ben', callId, 'In 15 minutes')
    await call(province, { kind: 'test' })
    expect(await callOf('ben')).toMatchObject({ id: callId, answer: { text: 'In 15 minutes' } })
    expect(rollCallsOf((await db.doc('responders/ben').get()).data())).toHaveLength(2)
  })

  it('"I need help" always arrives, and no new question takes it away', async () => {
    const { callId } = await call(daet)
    await call(daet, { kind: 'test' })
    await answer('ben', callId, 'I need help')
    sendFcmToResponder.mockClear()
    await call(daet, { kind: 'come' })
    expect(rung()).toEqual(['cora'])
    expect((await callOf('ben'))?.answer?.text).toBe('I need help')
  })

  it('is settled by an office of theirs, and a new cry for help opens it again', async () => {
    const { callId } = await call(daet)
    await answer('cora', callId, 'I need help')
    const settle = (actor: typeof daet) =>
      settleRollCallCore(db, { ...key(), actor, responderUid: 'cora' })
    await expect(settle(fire as unknown as typeof daet)).rejects.toThrow('Not one of yours')
    await settle(daet)
    const { settledAt, settledBy } = (await callOf('cora')) ?? {}
    expect({ settledAt, settledBy }).toEqual({
      ...{ settledAt: NOW + tick * 1000, settledBy: 'Daet MDRRMO' },
    })
    await answer('cora', callId, 'I need help')
    expect((await callOf('cora'))?.answer?.gotAt).toBeGreaterThan(settledAt ?? 0)
  })
})
