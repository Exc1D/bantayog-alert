import { describe, it, expect } from 'vitest'
import { buildResponderBrief } from '../responder-brief.js'

describe('buildResponderBrief', () => {
  it('copies the callback number and life-safety answers for the responder', () => {
    expect(
      buildResponderBrief(
        { contactPhone: '+639171234567', exactLocation: { lat: 1, lng: 2 } },
        {
          triage: {
            peopleTrapped: true,
            peopleInjured: false,
            locationConfidence: 'exact',
            urgencyReason: '  Family on the roof  ',
          },
        },
      ),
    ).toEqual({
      reporterPhone: '+639171234567',
      callerWords: null,
      place: { pin: 'exact' },
      lifeSafety: { trapped: true, injured: false, urgencyReason: 'Family on the roof' },
    })
  })

  it('copies the rescue details the team plans around', () => {
    expect(
      buildResponderBrief(undefined, {
        triage: {
          peopleTrapped: true,
          peopleInjured: false,
          locationConfidence: 'manual',
          peopleNeedingHelp: 4,
          vulnerableGroups: ['older_adult', 'child', 'child'],
          peoplePosition: 'roof',
          reporterOnScene: false,
        },
      }).lifeSafety,
    ).toEqual({
      trapped: true,
      injured: false,
      peopleNeedingHelp: 4,
      vulnerableGroups: ['older_adult', 'child'],
      peoplePosition: 'roof',
      reporterOnScene: false,
    })
  })

  it('keeps the trapped flag when a rescue detail is malformed', () => {
    expect(
      buildResponderBrief(undefined, {
        triage: {
          peopleTrapped: true,
          peopleInjured: false,
          locationConfidence: 'exact',
          peopleNeedingHelp: -3,
          vulnerableGroups: 'child',
          peoplePosition: 'boat',
        },
      }).lifeSafety,
    ).toEqual({ trapped: true, injured: false })
  })

  it('raises no life-safety alert for an ordinary on-scene report with nobody at risk', () => {
    expect(
      buildResponderBrief(undefined, {
        triage: {
          peopleTrapped: false,
          peopleInjured: false,
          locationConfidence: 'exact',
          peoplePosition: 'ground_floor',
          reporterOnScene: true,
        },
      }),
    ).toEqual({ reporterPhone: null, callerWords: null, place: { pin: 'exact' } })
  })

  it('briefs the responder when people need help even if nobody is trapped or hurt', () => {
    expect(
      buildResponderBrief(undefined, {
        triage: {
          peopleTrapped: false,
          peopleInjured: false,
          locationConfidence: 'exact',
          vulnerableGroups: ['pwd'],
        },
      }).lifeSafety,
    ).toEqual({ trapped: false, injured: false, vulnerableGroups: ['pwd'] })
  })

  it('copies nothing when the phone was erased or never given', () => {
    expect(buildResponderBrief({ contactPhone: null }, {})).toEqual({
      reporterPhone: null,
      callerWords: null,
      place: { pin: 'exact' },
    })
    expect(buildResponderBrief(undefined, undefined)).toEqual({
      reporterPhone: null,
      callerWords: null,
      place: { pin: 'exact' },
    })
  })

  it('drops a phone that is not a normalized PH number rather than pass bad data on', () => {
    expect(buildResponderBrief({ contactPhone: '0917 123' }, undefined)).toEqual({
      reporterPhone: null,
      callerWords: null,
      place: { pin: 'exact' },
    })
  })

  it('ignores malformed triage and caps the urgency reason', () => {
    expect(buildResponderBrief(undefined, { triage: { peopleTrapped: 'yes' } })).toEqual({
      reporterPhone: null,
      callerWords: null,
      place: { pin: 'exact' },
    })
    const brief = buildResponderBrief(undefined, {
      triage: { peopleTrapped: false, peopleInjured: true, urgencyReason: 'x'.repeat(900) },
    })
    expect(brief.lifeSafety?.urgencyReason).toHaveLength(500)
  })

  it('omits life-safety when no one is at risk and no reason was given', () => {
    expect(
      buildResponderBrief(undefined, { triage: { peopleTrapped: false, peopleInjured: false } }),
    ).toEqual({ reporterPhone: null, callerWords: null, place: { pin: 'exact' } })
  })

  it('takes the words of the caller from the report, and only so many', () => {
    const report = { description: 'Water is at the window. '.repeat(100) }
    expect(buildResponderBrief(undefined, {}, report).callerWords).toHaveLength(1_000)
  })
})
