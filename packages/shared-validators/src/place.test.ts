import { describe, expect, it } from 'vitest'
import { placeFromOps } from './place.js'

describe('placeFromOps', () => {
  it('says what the pin shows for each way a citizen can answer "where is it?"', () => {
    const answered = (requiresLocationFollowUp: boolean, locationConfidence: string) =>
      placeFromOps({ requiresLocationFollowUp, triage: { locationConfidence } }).pin
    expect(answered(false, 'exact')).toBe('exact')
    expect(answered(true, 'approximate')).toBe('caller')
    expect(answered(true, 'exact')).toBe('caller')
    expect(answered(true, 'manual')).toBe('town')
  })

  it('trusts the pin once the office has set it, whatever the caller first said', () => {
    expect(
      placeFromOps({
        requiresLocationFollowUp: false,
        triage: { locationConfidence: 'manual', reporterOnScene: false },
        nearestLandmark: ' Tapat ng Shell ',
      }),
    ).toEqual({ pin: 'exact', landmark: 'Tapat ng Shell' })
  })

  it('reads records without these fields', () => {
    expect(placeFromOps(undefined)).toEqual({ pin: 'exact' })
    expect(placeFromOps({ nearestLandmark: ' ' })).toEqual({ pin: 'exact' })
  })
})
