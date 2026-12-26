import { describe, it, expect } from 'vitest'
import type { Draft } from './draft-store'
import { buildSmsReportBody } from './sms-report-body'

function makeDraft(overrides: Partial<Draft> = {}): Draft {
  return {
    id: 'd1',
    reportType: 'flood',
    barangay: 'Bagasbas',
    barangayId: 'Bagasbas',
    municipalityLabel: 'Daet',
    description: 'Water at roof level',
    severity: 'high',
    clientDraftRef: 'c1',
    publicRef: 'abc123de',
    secretHash: 'a'.repeat(64),
    correlationId: 'x',
    idempotencyKey: 'k',
    syncState: 'syncing',
    retryCount: 0,
    clientCreatedAt: 0,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }
}

describe('buildSmsReportBody', () => {
  it('carries everything a dispatcher needs when data is down', () => {
    const body = buildSmsReportBody(
      makeDraft({
        triage: {
          peopleTrapped: true,
          peopleInjured: true,
          locationConfidence: 'exact',
          urgencyReason: 'Lola cannot swim',
        },
        nearestLandmark: 'Chapel',
        location: { lat: 14.123456789, lng: 122.987654321 },
        contact: { phone: '+639171234567', smsConsent: true },
      }),
    )

    expect(body).toBe(
      [
        'BANTAYOG ABC123DE',
        'FLOOD - PEOPLE TRAPPED, INJURED',
        'Water at roof level',
        'Why urgent: Lola cannot swim',
        'Brgy Bagasbas, Daet, near Chapel',
        'GPS 14.12346,122.98765',
        'Callback +639171234567',
      ].join('\n'),
    )
  })

  it('adds headcount, vulnerable people, position and an off-scene reporter in plain ASCII', () => {
    const body = buildSmsReportBody(
      makeDraft({
        triage: {
          peopleTrapped: true,
          peopleInjured: false,
          locationConfidence: 'exact',
          peopleNeedingHelp: 4,
          vulnerableGroups: ['older_adult', 'child'],
          peoplePosition: 'roof',
          reporterOnScene: false,
        },
      }),
    )

    expect(body.split('\n')).toEqual([
      'BANTAYOG ABC123DE',
      'FLOOD - PEOPLE TRAPPED',
      '4 people, older adult, child or infant, on the roof',
      'Reporter is not with them',
      'Water at roof level',
      'Brgy Bagasbas, Daet',
    ])
    // eslint-disable-next-line no-control-regex
    expect(body).toMatch(/^[\x00-\x7F]*$/)
  })

  it('skips rescue values it has no label for instead of failing', () => {
    // A draft saved by another app version can hold values this one lacks.
    const triage = JSON.parse(
      '{"peopleTrapped":true,"peopleInjured":false,"locationConfidence":"exact",' +
        '"peopleNeedingHelp":2,"vulnerableGroups":["child","bedridden"],"peoplePosition":"attic"}',
    ) as NonNullable<Draft['triage']>

    const body = buildSmsReportBody(makeDraft({ triage }))

    expect(body.split('\n')).toContain('2 people, child or infant')
  })

  // Rescuers must not drive to the town hall because a message called it "GPS".
  it('gives no GPS and no barangay for a town picked by hand', () => {
    const { barangayId: _barangay, ...townOnly } = makeDraft({
      barangay: 'Daet',
      location: { lat: 14.1, lng: 122.95 },
      triage: { peopleTrapped: false, peopleInjured: false, locationConfidence: 'manual' },
    })
    expect(buildSmsReportBody(townOnly).split('\n')).toEqual([
      'BANTAYOG ABC123DE',
      'FLOOD',
      'Water at roof level',
      'Daet',
    ])
  })

  it('omits what the citizen did not provide and caps a long description', () => {
    const { barangayId: _barangay, municipalityLabel: _town, ...noPlace } = makeDraft()
    const body = buildSmsReportBody({
      ...noPlace,
      reportType: 'storm_surge',
      description: 'x'.repeat(500),
    })

    expect(body.split('\n')).toEqual(['BANTAYOG ABC123DE', 'STORM SURGE', `${'x'.repeat(277)}...`])
  })
})
