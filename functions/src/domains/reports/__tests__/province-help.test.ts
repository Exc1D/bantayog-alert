import { beforeEach, expect, it } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import type { ProvinceAsk } from '@bantayog/shared-validators'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { answerTownCore, askedOfProvince, askProvinceCore } from '../province-help.js'

const db = adminTestDb('province-help-test')
const town = { uid: 'dina', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const province = { uid: 'pia', claims: { role: 'provincial_superadmin' } }
const at = (ms: number) => ({
  now: Timestamp.fromMillis(ms),
  idempotencyKey: crypto.randomUUID(),
  reportId: 'r1',
})
const asked = async () =>
  (await db.doc('reports/r1').get()).data()?.provinceAsk as ProvinceAsk | undefined
const events = async () =>
  (await db.collection('report_events').orderBy('at').get()).docs.map(
    (one) => one.get('eventType') as string,
  )

beforeEach(async () => {
  await db.recursiveDelete(db.collection('report_events'))
  await db.doc('reports/r1').set({ municipalityId: 'daet', status: 'verified' })
})

it('is asked, answered, and asked again for something else', async () => {
  await askProvinceCore(db, { ...at(1000), need: 'boat', actor: town })
  expect(await asked()).toEqual({ need: 'boat', at: 1000 })
  await answerTownCore(db, { ...at(2000), answer: 'cannot', askedAt: 1000, actor: province })
  expect(await asked()).toEqual({ need: 'boat', at: 1000, answer: 'cannot', answeredAt: 2000 })
  await askProvinceCore(db, { ...at(3000), need: 'people', actor: town })
  expect(await asked()).toEqual({ need: 'people', at: 3000 })
  await askProvinceCore(db, { ...at(4000), need: null, actor: town })
  expect(await asked()).toBeUndefined()
  expect(await events()).toEqual([
    'province_asked',
    'province_cannot',
    'province_asked',
    'province_ask_withdrawn',
  ])
})

it('never answers a question that the town has changed', async () => {
  await askProvinceCore(db, { ...at(1000), need: 'boat', actor: town })
  await askProvinceCore(db, { ...at(2000), need: 'ambulance', actor: town })
  await expect(
    answerTownCore(db, { ...at(3000), answer: 'helps', askedAt: 1000, actor: province }),
  ).rejects.toThrow('something else')
  expect(await asked()).toEqual({ need: 'ambulance', at: 2000 })
})

it('is only for an open incident of the own town', async () => {
  const labo = { uid: 'lia', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
  await expect(
    askProvinceCore(db, { ...at(1000), need: 'boat', actor: labo }),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  await db.doc('reports/r1').update({ status: 'closed' })
  await expect(askProvinceCore(db, { ...at(1000), need: 'boat', actor: town })).rejects.toThrow(
    'It is over',
  )
})

it('still waits for an answer after its incident was joined into another', () => {
  const open = { provinceAsk: { need: 'boat', at: 5 } }
  const done = { provinceAsk: { need: 'people', at: 1, answer: 'helps', answeredAt: 2 } }
  expect(askedOfProvince([{}, done, open])).toEqual(open)
  expect(askedOfProvince([done, {}])).toEqual(done)
  expect(askedOfProvince([{}, {}])).toEqual({})
})
