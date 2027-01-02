import { beforeEach, describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { closedRoadsOf, sheltersOf, townNumbersOf } from '@bantayog/shared-validators'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { changeTownHelpCore, changeTownHelpSchema } from '../change-town-help.js'

const db = adminTestDb('town-help-test')
let tick = 0
const extra = () => ({
  idempotencyKey: crypto.randomUUID(),
  now: Timestamp.fromMillis(1_800_000_000_000 + ++tick * 1000),
})
const daet = { uid: 'dina', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const labo = { uid: 'lito', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
const town = async () => (await db.doc('municipalities/daet').get()).data()
const gym = { name: 'Daet Gym', state: 'open' as const, barangay: 'Lag-on' }

const save = (
  entry: typeof gym | { name: string; state: 'full' } | null,
  more: { id?: string; seenAt?: number } = {},
  actor = daet,
) =>
  changeTownHelpCore(db, {
    ...{ municipalityId: 'daet', list: 'shelters' as const, entry, actor },
    ...more,
    ...extra(),
  })

beforeEach(async () => {
  await db.doc('municipalities/daet').set({ id: 'daet', label: 'Daet', mdrrmoHotline: '0540000' })
})

describe('what a town says about help', () => {
  it('adds a place to go, changes it, and takes it away again', async () => {
    const { id } = await save(gym)
    const [added] = sheltersOf(await town())
    expect(added).toMatchObject({ id, ...gym })

    await save({ name: 'Daet Gym', state: 'full' }, { id, seenAt: added?.updatedAt ?? 0 })
    // The barangay was left out this time, so it is gone.
    const [changed] = sheltersOf(await town())
    expect(changed).toMatchObject({ id, name: 'Daet Gym', state: 'full' })
    expect(changed?.barangay).toBeUndefined()

    await save(null, { id, seenAt: changed?.updatedAt ?? 0 })
    expect(sheltersOf(await town())).toEqual([])
    expect((await town())?.mdrrmoHotline).toBe('0540000')
  })

  it('never undoes what somebody else changed in the meantime', async () => {
    const { id } = await save(gym)
    const seenAt = sheltersOf(await town())[0]?.updatedAt ?? 0
    await save({ name: 'Daet Gym', state: 'full' }, { id, seenAt })

    await expect(save(gym, { id, seenAt })).rejects.toThrow('was changed')
    expect(sheltersOf(await town())[0]?.state).toBe('full')
  })

  it('does not bring back an entry that is gone', async () => {
    const { id } = await save(gym)
    const seenAt = sheltersOf(await town())[0]?.updatedAt ?? 0
    await save(null, { id, seenAt })
    await expect(save(gym, { id, seenAt })).rejects.toThrow('not there any more')
  })

  it('keeps the numbers in their own list', async () => {
    await save(gym)
    await changeTownHelpCore(db, {
      ...{ municipalityId: 'daet', list: 'numbers', actor: daet },
      entry: { name: 'Daet Fire Station', phone: '(054) 721-0000' },
      ...extra(),
    })
    expect(townNumbersOf(await town())).toMatchObject([{ name: 'Daet Fire Station' }])
    expect(sheltersOf(await town())).toHaveLength(1)
  })

  it('closes a road for everybody, and opens it again', async () => {
    await save(gym)
    const road = (entry: object | null, more: object = {}) =>
      changeTownHelpCore(db, {
        ...changeTownHelpSchema.parse({
          ...{ municipalityId: 'daet', list: 'roads', entry, ...more },
          idempotencyKey: crypto.randomUUID(),
        }),
        ...{ actor: daet, now: extra().now },
      })
    const bridge = { name: 'Bagasbas bridge', state: 'closed', location: { lat: 14.1, lng: 122.9 } }
    const { id } = await road(bridge)
    const [closed] = closedRoadsOf(await town())
    expect(closed).toMatchObject({ id, ...bridge })
    expect(sheltersOf(await town())).toHaveLength(1)

    await road(null, { id, seenAt: closed?.updatedAt })
    expect(closedRoadsOf(await town())).toEqual([])
  })

  it('wants to know where a closed road is', () => {
    const entry = { name: 'Some road', state: 'closed' }
    const input = {
      municipalityId: 'daet',
      list: 'roads',
      entry,
      idempotencyKey: crypto.randomUUID(),
    }
    expect(changeTownHelpSchema.safeParse(input).success).toBe(false)
  })

  it('works for a town that has no record yet', async () => {
    await db.doc('municipalities/daet').delete()
    await save(gym)
    expect(await town()).toMatchObject({ id: 'daet', label: 'Daet' })
    expect(sheltersOf(await town())).toHaveLength(1)
  })

  it('is refused for the town of somebody else', async () => {
    await expect(save(gym, {}, labo)).rejects.toThrow('Not your municipality')
  })

  it('writes down who changed what', async () => {
    await save(gym)
    const events = await db
      .collection('audit_events')
      .where('eventType', '==', 'town_help')
      .where('actor', '==', 'dina')
      .get()
    expect(events.docs.map((doc) => doc.data())).toContainEqual(
      expect.objectContaining({ action: 'added', list: 'shelters', name: 'Daet Gym' }),
    )
  })

  it('takes only the fields of the list it is about', () => {
    const base = { municipalityId: 'daet', idempotencyKey: crypto.randomUUID() }
    const parse = (rest: object) => changeTownHelpSchema.safeParse({ ...base, ...rest }).success
    expect(parse({ list: 'shelters', entry: gym })).toBe(true)
    expect(parse({ list: 'numbers', entry: gym })).toBe(false)
    expect(parse({ list: 'shelters', entry: null })).toBe(false)
    expect(parse({ list: 'numbers', entry: null, id: 'a', seenAt: 1 })).toBe(true)
    expect(parse({ list: 'shelters', entry: gym, id: 'a.b', seenAt: 1 })).toBe(false)
  })
})
