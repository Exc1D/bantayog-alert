import { describe, expect, it } from 'vitest'
import {
  buildFastReport,
  describeFastReport,
  whatFastReportNeeds,
  type FastReportAnswers,
} from './fast-report.js'

const DAET = { lat: 14.114, lng: 122.957 }
const answers: FastReportAnswers = {
  trapped: true,
  injured: false,
  reportType: 'flood',
  rescue: { peopleNeedingHelp: 4, vulnerableGroups: ['older_adult'] },
  notes: ' water is rising ',
  place: { choice: 'here', gps: DAET, townId: '', barangay: '', landmark: '' },
  phone: '0917 123 4567',
}

describe('describeFastReport', () => {
  it('says who needs help and how many, so the queue reads well without notes', () => {
    expect(describeFastReport({ trapped: true, injured: true, rescue: {} })).toBe(
      'Fast report: someone is trapped and hurt.',
    )
    expect(
      describeFastReport({ trapped: true, injured: false, rescue: { peopleNeedingHelp: 4 } }),
    ).toBe('Fast report: people are trapped. 4 people need help.')
  })

  it('keeps one person singular even when they are both trapped and hurt', () => {
    expect(
      describeFastReport({ trapped: true, injured: true, rescue: { peopleNeedingHelp: 1 } }),
    ).toBe('Fast report: someone is trapped and hurt. 1 person needs help.')
  })
})

describe('buildFastReport', () => {
  it('builds the same data the full form would, with a phone the server accepts', () => {
    expect(buildFastReport(answers)).toEqual({
      step1: {
        reportType: 'flood',
        description: 'Fast report: people are trapped. 4 people need help.',
        peopleTrapped: true,
        peopleInjured: false,
        urgencyReason: 'water is rising',
        rescue: {
          peopleNeedingHelp: 4,
          vulnerableGroups: ['older_adult'],
          reporterOnScene: true,
        },
        photoFile: null,
      },
      step2: {
        location: DAET,
        locationMethod: 'gps',
        locationConfidence: 'exact',
        reporterMsisdn: '+639171234567',
      },
    })
  })

  it('files an untyped report as "other" rather than guessing a hazard', () => {
    expect(buildFastReport({ ...answers, reportType: '' })?.step1.reportType).toBe('other')
  })

  it('says the reporter is not with them when it is somewhere else', () => {
    const place = { ...answers.place, choice: 'elsewhere' as const, townId: 'labo' }
    expect(buildFastReport({ ...answers, place })?.step1.rescue?.reporterOnScene).toBe(false)
  })

  it('claims nothing about being with them when that was not answered', () => {
    const report = buildFastReport({ ...answers, place: { ...answers.place, choice: null } })
    expect(report?.step1.rescue).not.toHaveProperty('reporterOnScene')
    expect(report?.step2.locationConfidence).toBe('approximate')
  })

  it('asks for who, where and a number, in that order, and builds nothing before', () => {
    const nowhere = { ...answers.place, gps: null, choice: null }
    const steps: [Partial<FastReportAnswers>, string][] = [
      [{ trapped: false, place: nowhere, phone: '' }, 'fast.missingWho'],
      [{ place: nowhere, phone: '' }, 'place.missingChoice'],
      [{ phone: '' }, 'contact.missingPhone'],
      [{ phone: '12345' }, 'contact.badPhone'],
    ]
    for (const [missing, message] of steps) {
      expect(whatFastReportNeeds({ ...answers, ...missing })).toBe(message)
      expect(buildFastReport({ ...answers, ...missing })).toBeNull()
    }
    expect(whatFastReportNeeds(answers)).toBeNull()
  })
})
