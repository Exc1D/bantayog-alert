import { describe, it, expect } from 'vitest'
import type { Report } from '../types'
import { compareTriagePriority, readLifeSafety } from './life-safety'

function report(overrides: Partial<Report>): Report {
  return {
    id: 'r',
    type: 'flood',
    severity: 'medium',
    status: 'new',
    municipality: 'Daet',
    barangay: 'Bagasbas',
    description: '',
    reporterName: '',
    reporterPhone: '',
    latitude: 0,
    longitude: 0,
    createdAt: '2026-12-16T01:00:00.000Z',
    updatedAt: '',
    ...overrides,
  }
}

describe('readLifeSafety', () => {
  it('reads the citizen triage answers stored on report_ops', () => {
    expect(
      readLifeSafety({
        peopleTrapped: true,
        peopleInjured: false,
        locationConfidence: 'exact',
        urgencyReason: ' Family on the roof ',
      }),
    ).toEqual({ trapped: true, injured: false, urgencyReason: 'Family on the roof' })
  })

  it('reads the rescue details a dispatcher plans around', () => {
    expect(
      readLifeSafety({
        peopleTrapped: false,
        peopleInjured: false,
        locationConfidence: 'exact',
        peopleNeedingHelp: 2,
        vulnerableGroups: ['pwd'],
        peoplePosition: 'upper_floor',
      }),
    ).toEqual({
      trapped: false,
      injured: false,
      peopleNeedingHelp: 2,
      vulnerableGroups: ['pwd'],
      peoplePosition: 'upper_floor',
    })
  })

  it('returns undefined when nobody is at risk and no reason was given', () => {
    expect(readLifeSafety({ peopleTrapped: false, peopleInjured: false })).toBeUndefined()
  })

  it('ignores malformed data instead of throwing', () => {
    expect(readLifeSafety(undefined)).toBeUndefined()
    expect(readLifeSafety('trapped')).toBeUndefined()
    expect(readLifeSafety({ peopleTrapped: 'yes' })).toBeUndefined()
  })
})

describe('compareTriagePriority', () => {
  it('puts trapped, then injured, above higher severity without people at risk', () => {
    const sorted = [
      report({ id: 'high', severity: 'high' }),
      report({ id: 'injured', severity: 'medium', lifeSafety: { trapped: false, injured: true } }),
      report({ id: 'trapped', severity: 'low', lifeSafety: { trapped: true, injured: false } }),
    ].sort(compareTriagePriority)

    expect(sorted.map((r) => r.id)).toEqual(['trapped', 'injured', 'high'])
  })

  it('serves the longest-waiting report first within the same priority', () => {
    const sorted = [
      report({ id: 'newer', createdAt: '2026-12-16T02:00:00.000Z' }),
      report({ id: 'older', createdAt: '2026-12-16T01:00:00.000Z' }),
      report({ id: 'unknown-time', createdAt: '' }),
    ].sort(compareTriagePriority)

    expect(sorted.map((r) => r.id)).toEqual(['older', 'newer', 'unknown-time'])
  })
})
