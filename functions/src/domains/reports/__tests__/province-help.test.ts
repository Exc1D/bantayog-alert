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
  (await db.doc('reports/r1').get()).data()?.provinceAsks as ProvinceAsk[] | undefined
const events = async () =>
  (await db.collection('report_events').orderBy('at').get()).docs.map(
    (one) => one.get('eventType') as string,
  )

beforeEach(async () => {
  await db.recursiveDelete(db.collection('report_events'))
  await db.doc('reports/r1').set({ municipalityId: 'daet', status: 'verified' })
})

it('keeps a promise when something else is asked and refused', async () => {
  await askProvinceCore(db, { ...at(1000), need: 'boat', actor: town })
  await answerTownCore(db, { ...at(2000), answer: 'helps', askedAt: 1000, actor: province })
  await askProvinceCore(db, { ...at(3000), need: 'ambulance', actor: town })
  await answerTownCore(db, { ...at(4000), answer: 'cannot', askedAt: 3000, actor: province })
  const boat = { need: 'boat', at: 1000, answer: 'helps', answeredAt: 2000 }
  expect(await asked()).toEqual([
    boat,
    { need: 'ambulance', at: 3000, answer: 'cannot', answeredAt: 4000 },
  ])
  // A second try takes the place of the "no". The same that is open already is asked once.
  await askProvinceCore(db, { ...at(5000), need: 'ambulance', actor: town })
  await askProvinceCore(db, { ...at(6000), need: 'boat', actor: town })
  expect(await asked()).toEqual([boat, { need: 'ambulance', at: 5000 }])
  expect(await events()).toEqual([
    ...['province_asked', 'province_helps', 'province_asked', 'province_cannot'],
    'province_asked',
  ])
})

it('tells the province to stop what it had promised, and waits until they know', async () => {
  await askProvinceCore(db, { ...at(1000), need: 'boat', actor: town })
  await answerTownCore(db, { ...at(2000), answer: 'helps', askedAt: 1000, actor: province })
  await askProvinceCore(db, { ...at(3000), dropAskedAt: 1000, actor: town })
  expect(await asked()).toMatchObject([{ need: 'boat', withdrawnAt: 3000 }])
  await expect(
    answerTownCore(db, { ...at(4000), answer: 'helps', askedAt: 1000, actor: province }),
  ).rejects.toThrow('does not need it')
  await answerTownCore(db, { ...at(5000), answer: 'seen', askedAt: 1000, actor: province })
  expect(await asked()).toEqual([])
})

it('just goes when nobody had promised anything', async () => {
  await askProvinceCore(db, { ...at(1000), need: 'boat', actor: town })
  await askProvinceCore(db, { ...at(2000), dropAskedAt: 1000, actor: town })
  expect(await asked()).toEqual([])
  await expect(
    answerTownCore(db, { ...at(3000), answer: 'helps', askedAt: 1000, actor: province }),
  ).rejects.toThrow('has changed this')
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
  const open = { need: 'boat', at: 5 }
  const done = { need: 'people', at: 1, answer: 'helps', answeredAt: 2 }
  expect(askedOfProvince([{}, { provinceAsks: [open] }, { provinceAsks: [done] }])).toEqual({
    provinceAsks: [done, open],
  })
  expect(askedOfProvince([{}, {}])).toEqual({})
})
