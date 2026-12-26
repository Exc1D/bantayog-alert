import { describe, expect, it } from 'vitest'
import { isOnePlace, placeFromOps } from './place.js'

describe('isOnePlace', () => {
  const here = { place: { lat: 14.11, lng: 122.95 }, doubt: false }
  const at = (lat: number) => ({ place: { lat, lng: 122.95 }, doubt: false })
  it('is only true for two sure pins next to each other', () => {
    expect(isOnePlace(here, at(14.111))).toBe(true)
    expect(isOnePlace(here, at(14.112))).toBe(false)
    expect(isOnePlace(here, { ...here, doubt: true })).toBe(false)
    expect(isOnePlace({ doubt: false }, { doubt: false })).toBe(false)
  })
})

describe('placeFromOps', () => {
  it('says when the callers mean different places', () => {
    const ops = { requiresLocationFollowUp: true, placeDisputed: true }
    expect(placeFromOps(ops).pin).toBe('disputed')
  })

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
