import { beforeAll, expect, it } from 'vitest'
import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { reverseGeocodeToMunicipality } from '../geocode.js'

const db = adminTestDb('geocode-test')

beforeAll(async () => {
  await db.recursiveDelete(db.collection('municipalities'))
  await db.doc('municipalities/daet').set({ label: 'Daet', centroid: { lat: 14.1, lng: 122.95 } })
  // An office that only saved its hotline.
  await db.doc('municipalities/labo').set({ mdrrmoHotline: '+639175550101' })
})

it.each(CAMARINES_NORTE_MUNICIPALITIES)(
  'knows that a pin in $label is in $label, whatever is saved about the town',
  async ({ id, label, centroid }) => {
    const found = await reverseGeocodeToMunicipality(db, centroid)
    expect(found).toMatchObject({ municipalityId: id, municipalityLabel: label })
  },
)

it('does not know a pin far outside the province', async () => {
  expect(await reverseGeocodeToMunicipality(db, { lat: 7, lng: 125 })).toBeNull()
})
