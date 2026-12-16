import { describe, expect, it } from 'vitest'
import { buildFastReport, describeFastReport } from './fast-report.js'

const gps = { method: 'gps' as const, location: { lat: 14.1122, lng: 122.9553 } }

describe('describeFastReport', () => {
  it('says who needs help and how many, so the queue reads well without notes', () => {
    expect(describeFastReport({ trapped: true, injured: false, rescue: {} })).toBe(
      'Fast report: someone is trapped.',
    )
    expect(
      describeFastReport({ trapped: true, injured: true, rescue: { peopleNeedingHelp: 3 } }),
    ).toBe('Fast report: people are trapped and hurt. 3 people need help.')
    expect(
      describeFastReport({ trapped: false, injured: true, rescue: { peopleNeedingHelp: 1 } }),
    ).toBe('Fast report: someone is hurt. 1 person needs help.')
  })

  it('keeps one person singular even when they are both trapped and hurt', () => {
    expect(
      describeFastReport({ trapped: true, injured: true, rescue: { peopleNeedingHelp: 1 } }),
    ).toBe('Fast report: someone is trapped and hurt. 1 person needs help.')
  })
})

describe('buildFastReport', () => {
  it('builds the same wizard data a full report would, with a normalized phone', () => {
    const result = buildFastReport({
      trapped: true,
      injured: false,
      reportType: 'flood',
      rescue: { peopleNeedingHelp: 2, reporterOnScene: true },
      notes: '  water up to the roof  ',
      location: gps,
      phone: '0917 123 4567',
    })

    expect(result).toEqual({
      status: 'ok',
      step1: {
        reportType: 'flood',
        description: 'Fast report: people are trapped. 2 people need help.',
        peopleTrapped: true,
        peopleInjured: false,
        urgencyReason: 'water up to the roof',
        rescue: { peopleNeedingHelp: 2, reporterOnScene: true },
        photoFile: null,
      },
      step2: {
        location: gps.location,
        reporterName: '',
        reporterMsisdn: '+639171234567',
        locationMethod: 'gps',
        locationConfidence: 'exact',
      },
    })
  })

  it('files an untyped report as "other" rather than guessing a hazard', () => {
    const result = buildFastReport({
      trapped: false,
      injured: true,
      rescue: {},
      notes: '',
      location: gps,
      phone: '09171234567',
    })
    expect(result.status === 'ok' && result.step1.reportType).toBe('other')
    expect(result.status === 'ok' && 'urgencyReason' in result.step1).toBe(false)
  })

  it('marks a GPS fix as approximate when the reporter is not with the people', () => {
    const result = buildFastReport({
      trapped: true,
      injured: false,
      rescue: { reporterOnScene: false },
      notes: '',
      location: gps,
      phone: '09171234567',
    })
    expect(result.status === 'ok' && result.step2.locationConfidence).toBe('approximate')
  })

  it('trusts a GPS fix as exact only when the reporter says they are with the people', () => {
    const build = (reporterOnScene?: boolean) =>
      buildFastReport({
        trapped: true,
        injured: false,
        rescue: reporterOnScene === undefined ? {} : { reporterOnScene },
        notes: '',
        location: gps,
        phone: '09171234567',
      })
    const confidence = (result: ReturnType<typeof build>) =>
      result.status === 'ok' ? result.step2.locationConfidence : undefined

    expect(confidence(build(true))).toBe('exact')
    // Unanswered: the phone may be far from them, so MDRRMO confirms the spot.
    expect(confidence(build())).toBe('approximate')
  })

  it('uses the municipality centre for a manual location and keeps the barangay', () => {
    const result = buildFastReport({
      trapped: true,
      injured: false,
      rescue: {},
      notes: '',
      location: {
        method: 'manual',
        municipalityId: 'daet',
        barangay: 'Lag-on',
        landmark: 'chapel',
      },
      phone: '09171234567',
    })
    expect(result.status).toBe('ok')
    if (result.status !== 'ok') return
    expect(result.step2).toMatchObject({
      locationMethod: 'manual',
      locationConfidence: 'manual',
      municipalityId: 'daet',
      municipalityLabel: 'Daet',
      barangayId: 'Lag-on',
      nearestLandmark: 'chapel',
    })
    expect(result.step2.location.lat).not.toBe(0)
  })

  it('refuses to send until it knows who, where, and a number to call back', () => {
    const base = {
      trapped: true,
      injured: false,
      rescue: {},
      notes: '',
      location: gps,
      phone: '09171234567',
    }
    expect(buildFastReport({ ...base, trapped: false })).toEqual({
      status: 'error',
      field: 'who',
      message: 'Tap who needs help: trapped, hurt, or both.',
    })
    expect(buildFastReport({ ...base, location: null })).toMatchObject({
      status: 'error',
      field: 'location',
    })
    expect(
      buildFastReport({ ...base, location: { method: 'manual', municipalityId: '' } }),
    ).toMatchObject({ status: 'error', field: 'location' })
    expect(buildFastReport({ ...base, phone: '' })).toMatchObject({
      status: 'error',
      field: 'phone',
    })
    expect(buildFastReport({ ...base, phone: '12345' })).toMatchObject({
      status: 'error',
      field: 'phone',
    })
  })
})
