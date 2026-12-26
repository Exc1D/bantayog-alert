import { describe, expect, it } from 'vitest'
import { nearestTown, toReportPlace, whatPlaceNeeds, type PlaceAnswer } from './place.js'

const DAET = { lat: 14.114, lng: 122.957 }
const MANILA = { lat: 14.6, lng: 120.98 }

const unanswered: PlaceAnswer = {
  choice: null,
  gps: null,
  townId: '',
  barangay: '',
  landmark: '',
}

describe('nearestTown', () => {
  it('names the closest town, and nothing outside the province', () => {
    expect(nearestTown(DAET)).toMatchObject({ id: 'daet', label: 'Daet' })
    expect(nearestTown(MANILA)).toBeNull()
  })
})

describe('whatPlaceNeeds', () => {
  it('asks for one thing at a time', () => {
    expect(whatPlaceNeeds(unanswered)).toBe('place.missingChoice')
    expect(whatPlaceNeeds({ ...unanswered, choice: 'here' })).toBe('place.finding')
    expect(whatPlaceNeeds({ ...unanswered, choice: 'here', gps: DAET })).toBeNull()
    expect(whatPlaceNeeds({ ...unanswered, choice: 'elsewhere', gps: DAET })).toBe(
      'place.missingTown',
    )
    expect(whatPlaceNeeds({ ...unanswered, choice: 'elsewhere', townId: 'labo' })).toBeNull()
  })
})

describe('toReportPlace', () => {
  it('trusts GPS as exact only when it happens right where the person is', () => {
    const place = (choice: PlaceAnswer['choice']) =>
      toReportPlace({ ...unanswered, choice, gps: DAET })
    expect(place('here')).toEqual({
      location: DAET,
      locationMethod: 'gps',
      locationConfidence: 'exact',
    })
    expect(place('near')?.locationConfidence).toBe('approximate')
  })

  // The phone's own spot is a guess: whoever needs help may be in another town.
  it('builds no place from GPS alone', () => {
    expect(whatPlaceNeeds({ ...unanswered, gps: DAET })).toBe('place.missingChoice')
    expect(toReportPlace({ ...unanswered, gps: DAET })).toBeNull()
  })

  it('uses the town center for somewhere else, never the phone', () => {
    const place = toReportPlace({
      choice: 'elsewhere',
      gps: DAET,
      townId: 'labo',
      barangay: 'Fundado',
      landmark: '  beside the chapel ',
    })
    expect(place).toMatchObject({
      locationMethod: 'manual',
      locationConfidence: 'manual',
      municipalityId: 'labo',
      municipalityLabel: 'Labo',
      barangayId: 'Fundado',
      nearestLandmark: 'beside the chapel',
    })
    expect(place?.location).not.toEqual(DAET)
  })

  it('is null while the place is not known', () => {
    expect(toReportPlace({ ...unanswered, choice: 'here' })).toBeNull()
    expect(toReportPlace({ ...unanswered, choice: 'elsewhere', townId: 'atlantis' })).toBeNull()
  })
})
