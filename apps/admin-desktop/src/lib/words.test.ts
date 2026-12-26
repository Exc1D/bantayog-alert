import { describe, expect, it } from 'vitest'
import { DISPATCH_STATES, REPORT_STATES } from '@bantayog/shared-validators'
import {
  ago,
  countdown,
  distance,
  failure,
  peopleAtRisk,
  phoneNumber,
  reportStatus,
  teamStatus,
  typeName,
} from './words'

describe('words on screen', () => {
  it('has plain words for every status the server can send', () => {
    // Falling back to the server's own word means a phrase is missing.
    const missing = [
      ...REPORT_STATES.filter((s) => s !== 'draft_inbox' && reportStatus(s) === typeName(s)),
      ...DISPATCH_STATES.filter((s) => teamStatus(s) === typeName(s)),
    ]
    expect(missing.filter((s) => s !== 'closed')).toEqual([])
  })

  it('says how many people are trapped or hurt', () => {
    expect(peopleAtRisk({ trapped: true, injured: false, peopleNeedingHelp: 1 })).toBe(
      '1 person trapped',
    )
    expect(peopleAtRisk({ trapped: true, injured: true, peopleNeedingHelp: 4 })).toBe(
      '4 people trapped and hurt',
    )
    expect(peopleAtRisk({ trapped: false, injured: true })).toBe('People hurt')
    expect(peopleAtRisk({ trapped: false, injured: false })).toBeNull()
  })

  it('writes phone numbers the way people read them out', () => {
    expect(phoneNumber('+639171234567')).toBe('0917 123 4567')
    expect(phoneNumber('(054) 721-1216')).toBe('(054) 721-1216')
  })

  it('writes times and distances', () => {
    const now = 10 * 86_400_000
    expect(ago(now - 30_000, now)).toBe('just now')
    expect(ago(now - 59 * 60_000, now)).toBe('59 min ago')
    expect(ago(now - 86_400_000, now)).toBe('1 day ago')
    expect(ago(0, now)).toBe('time not known')
    expect(countdown(now + 65_000, now)).toBe('1:05')
    expect(countdown(now - 1, now)).toBe('0:00')
    expect(distance(0.05)).toBe('under 100 m')
    expect(distance(0.44)).toBe('400 m')
    expect(distance(12.34)).toBe('12.3 km')
  })

  it('never claims nothing happened when the connection was lost', () => {
    expect(failure(new Error('deadline-exceeded'))).toContain('Look if it went through')
    expect(failure(new Error('something odd'))).toContain('Try again')
  })
})
