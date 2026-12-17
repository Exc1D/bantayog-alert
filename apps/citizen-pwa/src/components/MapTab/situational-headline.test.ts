import { describe, expect, it } from 'vitest'

import { translate, type Language } from '../../utils/translations.js'
import { buildSituationalHeadline as buildHeadline } from './situational-headline.js'

type HeadlineInput = Parameters<typeof buildHeadline>[0]

function headlineIn(language: Language, input: HeadlineInput): string {
  const { key, vars } = buildHeadline(input)
  return translate(language, key, vars)
}

const buildSituationalHeadline = (input: HeadlineInput) => headlineIn('en', input)

describe('buildSituationalHeadline', () => {
  it('shows a calm headline when no alerts or incidents are active', () => {
    expect(
      buildSituationalHeadline({
        alertCount: 0,
        incidentCount: 0,
        municipalityLabel: 'Daet',
      }),
    ).toBe('Daet is calm. No active alerts.')
  })

  it('defaults to this area when the municipality label is missing or empty', () => {
    expect(
      buildSituationalHeadline({
        alertCount: 0,
        incidentCount: 0,
      }),
    ).toBe('This area is calm. No active alerts.')
    expect(
      buildSituationalHeadline({
        alertCount: 0,
        incidentCount: 0,
        municipalityLabel: ' ',
      }),
    ).toBe('This area is calm. No active alerts.')
  })

  it('uses singular alert and incident copy at count one', () => {
    expect(
      buildSituationalHeadline({
        alertCount: 1,
        incidentCount: 0,
        municipalityLabel: 'Daet',
      }),
    ).toBe('1 active alert. Tap Alerts to view.')
    expect(
      buildSituationalHeadline({
        alertCount: 0,
        incidentCount: 1,
        municipalityLabel: 'Daet',
      }),
    ).toBe('1 incident reported nearby.')
  })

  it('uses plural alert and incident copy above count one', () => {
    expect(
      buildSituationalHeadline({
        alertCount: 2,
        incidentCount: 0,
        municipalityLabel: 'Daet',
      }),
    ).toBe('2 active alerts. Tap Alerts to view.')
    expect(
      buildSituationalHeadline({
        alertCount: 0,
        incidentCount: 3,
        municipalityLabel: 'Daet',
      }),
    ).toBe('3 incidents reported nearby.')
  })

  it('prioritizes active alerts with a path to the Alerts tab', () => {
    expect(
      buildSituationalHeadline({
        alertCount: 2,
        incidentCount: 4,
        municipalityLabel: 'Daet',
      }),
    ).toBe('2 active alerts. Tap Alerts to view.')
  })

  it('keeps active alert copy global instead of municipality-scoped', () => {
    expect(
      buildSituationalHeadline({
        alertCount: 2,
        incidentCount: 0,
        municipalityLabel: 'Daet',
      }),
    ).toBe('2 active alerts. Tap Alerts to view.')
  })
})

describe('buildSituationalHeadline in Filipino', () => {
  it('reads alerts, incidents and calm in Filipino', () => {
    expect(headlineIn('fil', { alertCount: 2, incidentCount: 0 })).toBe(
      '2 aktibong alerto. I-tap ang Mga Alerto para makita.',
    )
    expect(headlineIn('fil', { alertCount: 0, incidentCount: 1 })).toBe(
      '1 insidente ang naiulat sa malapit.',
    )
    expect(headlineIn('fil', { alertCount: 0, incidentCount: 0, municipalityLabel: 'Daet' })).toBe(
      'Kalmado ang Daet. Walang aktibong alerto.',
    )
    expect(headlineIn('fil', { alertCount: 0, incidentCount: 0 })).toBe(
      'Kalmado ang lugar na ito. Walang aktibong alerto.',
    )
  })
})
