import { beforeEach, describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { judgePostCore, postAsOfficeCore, stopPostingCore } from '../community.js'
import { findPostingStop, stopRef } from '../posting-stops.js'
import { situationFlagCounterCore } from '../situation-flag-counter.js'
import { setCitizenContentVisibilityCore } from '../citizen-content-visibility.js'

const db = adminTestDb('community-test')
const NOW = Date.now()
const DAY = 24 * 60 * 60_000
const daet = { uid: 'dina', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const labo = { uid: 'lito', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
const province = { uid: 'pia', claims: { role: 'provincial_superadmin' } }

const by = (actor: typeof daet | typeof province) => ({
  actor,
  now: Timestamp.fromMillis(NOW),
  idempotencyKey: crypto.randomUUID(),
})
const post = async (id = 'p1') =>
  (await db.collection('situation_updates').doc(id).get()).data() ?? {}
const write = (where: string, actor: typeof daet | typeof province = daet, isPinned = false) =>
  postAsOfficeCore(db, { ...by(actor), where, words: 'Classes are cancelled.', isPinned })
type Change = Parameters<typeof judgePostCore>[1]['change']
const judge = (change: Change, actor: typeof daet | typeof province = daet, postId = 'p1') =>
  judgePostCore(db, { ...by(actor), postId, change })
type Stop = Parameters<typeof stopPostingCore>[1]['stop']
const stop = (how: Stop, actor: typeof daet | typeof province = daet, where?: string) =>
  stopPostingCore(db, { ...by(actor), postId: 'p1', stop: how, ...(where && { where }) })
const stopped = (townId: string, now = NOW) => findPostingStop(db, { uid: 'ana', townId, now })

const flagDoc = (id: string) =>
  db.collection('situation_updates').doc('p1').collection('reports').doc(id)
let flagsSoFar = 0
const flagOf = (reporterUid: string, reason: string) => {
  flagsSoFar += 1
  return { reporterUid, reason, createdAt: NOW + flagsSoFar }
}
const flag = async (who: string, reason: string) => {
  await flagDoc(crypto.randomUUID()).set(flagOf(who, reason))
  await situationFlagCounterCore(db, 'p1', who)
}

beforeEach(async () => {
  await db.recursiveDelete(db.doc('situation_updates/p1'))
  await Promise.all(['daet', 'province'].map((where) => stopRef(db, where, 'ana').delete()))
  await db.doc('situation_updates/p1').set({
    ...{ authorUid: 'ana', municipalityId: 'daet', municipalityLabel: 'Daet' },
    ...{ body: 'The bridge fell', visibility: 'public', reportedCount: 0, createdAt: NOW },
    ...{ hazardType: 'other', condition: 'other' },
  })
})

describe('a post of the office', () => {
  it('carries the name of the office, and not of the admin', async () => {
    const { postId } = await write('daet', daet, true)
    const written = await post(postId)
    expect(written).toMatchObject({
      ...{ office: 'Daet MDRRMO', municipalityId: 'daet', body: 'Classes are cancelled.' },
      ...{ isPinned: true, visibility: 'public' },
    })
    expect(JSON.stringify(written)).not.toContain('dina')
  })

  it('reaches every town only from the province', async () => {
    const { postId } = await write('province', province)
    expect(await post(postId)).toMatchObject({
      ...{ office: 'Camarines Norte PDRRMO', municipalityId: 'province' },
    })
    await expect(write('province')).rejects.toThrow('Only the province')
    await expect(write('daet', labo)).rejects.toThrow('Not your municipality')
  })

  it('is taken from the top again, and is never judged', async () => {
    const { postId } = await write('daet', daet, true)
    await judge({ kind: 'pin', isPinned: false }, daet, postId)
    expect((await post(postId)).isPinned).toBe(false)
    await expect(
      judge({ kind: 'verdict', isTrue: false, words: 'No' }, daet, postId),
    ).rejects.toThrow('post of an office')
    await expect(judge({ kind: 'pin', isPinned: true })).rejects.toThrow('Only a post of an office')
  })
})

describe('a post of a neighbor', () => {
  it('can be called untrue, with what is true', async () => {
    await judge({ kind: 'verdict', isTrue: false, words: 'The bridge is open.' })
    expect((await post()).verdict).toEqual({
      ...{ isTrue: false, words: 'The bridge is open.', office: 'Daet MDRRMO', at: NOW },
    })
    await judge({ kind: 'no_verdict' })
    expect((await post()).verdict).toBeNull()
    await expect(judge({ kind: 'keep' }, labo)).rejects.toThrow('not in your municipality')
  })

  it('waits for somebody when people flag it, until it is kept or hidden', async () => {
    await flag('ben', 'private')
    expect(await post()).toMatchObject({ isFlagged: true, reportedCount: 1 })
    await judge({ kind: 'keep' })
    expect(await post()).toMatchObject({ isFlagged: false, reportedCount: 1 })
    await flag('cel', 'private')
    expect(await post()).toMatchObject({ isFlagged: true, flags: { private: 2 } })
    await setCitizenContentVisibilityCore(db, {
      ...{ surface: 'feed', contentId: 'p1', visibility: 'internal', reason: 'other' },
      ...{ actor: daet, now: NOW },
    })
    expect(await post()).toMatchObject({ isFlagged: false, visibility: 'internal' })
  })

  it('counts people, so one angry neighbor never looks like a crowd', async () => {
    await flag('ben', 'private')
    await flag('ben', 'untrue')
    await flag('cel', 'Needs review')
    expect(await post()).toMatchObject({ reportedCount: 2, flags: { untrue: 1 } })
    expect((await post()).flags).toEqual({ untrue: 1 })
    await judge({ kind: 'keep' })
    // What the office let stay does not come back because the same person asks again.
    await flag('ben', 'hurtful')
    expect(await post()).toMatchObject({ isFlagged: false, reportedCount: 2 })
  })

  it('is flagged when both taps of one person arrive before the first is counted', async () => {
    await Promise.all(['a', 'b'].map((id) => flagDoc(id).set(flagOf('ben', 'untrue'))))
    await situationFlagCounterCore(db, 'p1', 'ben')
    await situationFlagCounterCore(db, 'p1', 'ben')
    expect(await post()).toMatchObject({ isFlagged: true, reportedCount: 1 })
  })

  it('does nothing about a post that is gone', async () => {
    await db.doc('situation_updates/p1').delete()
    await flag('ben', 'untrue')
    expect(await post()).toEqual({})
  })
})

describe('a person who may not post', () => {
  it('is stopped in one town by the town, for as long as it said', async () => {
    await stop({ why: 'untrue', days: 1 })
    expect(await stopped('daet')).toEqual({
      ...{ office: 'Daet MDRRMO', why: 'untrue', until: NOW + DAY },
    })
    expect(await stopped('labo')).toBeUndefined()
    expect(await stopped('daet', NOW + DAY)).toBeUndefined()
  })

  it('is stopped everywhere by the province, until it is allowed again', async () => {
    await stop({ why: 'hurtful', days: null }, province)
    expect(await stopped('labo', NOW + 400 * DAY)).toMatchObject({ until: null })
    await expect(stop(null)).rejects.toThrow('can already post')
    await stop(null, province)
    expect(await stopped('labo')).toBeUndefined()
  })

  it('gets the word of the province over the word of a town, and not the other way', async () => {
    await stop({ why: 'untrue', days: null })
    await stop(null, province, 'daet')
    expect(await stopped('daet')).toBeUndefined()
    await stop({ why: 'untrue', days: null }, province)
    await expect(stop(null, daet, 'province')).rejects.toThrow('Only the province')
    expect(await stopped('daet')).toBeDefined()
  })

  it('is not stopped by another town', async () => {
    await expect(stop({ why: 'untrue', days: 7 }, labo)).rejects.toThrow('Not your municipality')
  })
})
