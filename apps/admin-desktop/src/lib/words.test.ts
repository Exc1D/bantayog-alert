import { describe, expect, it } from 'vitest'
import { DISPATCH_STATES, REPORT_STATES } from '@bantayog/shared-validators'
import { DONE_STATUSES, type Team } from './incidents'
import type { Trouble, TroubleKind } from './troubles'
import {
  ago,
  countdown,
  distance,
  failure,
  headline,
  peopleAtRisk,
  phoneNumber,
  doneStatus,
  teamStatus,
  typeName,
} from './words'

describe('words on screen', () => {
  it('has plain words for every status the server can send', () => {
    // Falling back to the server's own word means a phrase is missing.
    const missing = [
      ...REPORT_STATES.filter((s) => DONE_STATUSES.includes(s) && doneStatus(s) === typeName(s)),
      ...DISPATCH_STATES.filter((s) => teamStatus(s) === typeName(s)),
    ]
    expect(missing.filter((s) => s !== 'closed')).toEqual([])
  })

  it('says how many people are trapped or hurt', () => {
    expect(peopleAtRisk({ trapped: true, injured: false, peopleNeedingHelp: 1 })).toBe(
      'People trapped. 1 needs help',
    )
    expect(peopleAtRisk({ trapped: true, injured: true, peopleNeedingHelp: 4 })).toBe(
      'People trapped and hurt. 4 need help',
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
    // A lost connection reaches the app as "internal", the same as a crash.
    const lost = Object.assign(new Error('internal'), { code: 'functions/internal' })
    expect(failure(lost)).toContain('We do not know if this was done')
    expect(failure(new Error('Cannot dispatch from status new'))).toContain('has not checked')
    expect(failure(new Error('something odd'))).toContain('Try again')
  })

  it('names who did not come, and counts them when there are more', () => {
    const names = {
      team: ({ responderUid }: { responderUid: string }) => responderUid,
      agency: () => 'BFP',
    }
    const team = (responderUid: string, status = 'declined') =>
      ({ dispatchId: responderUid, responderUid, agencyId: 'bfp', status }) as Team
    const lost = (kind: TroubleKind, who: string): Trouble => ({ kind, at: 1, team: team(who) })
    const no = lost('said_no', 'Ana')
    expect(headline([no], [team('Ana')], names)).toBe('Ana said no')
    expect(headline([no], [team('Ana'), team('Ben', 'en_route')], names)).toBe(
      '1 of 2 teams could not go',
    )
    expect(headline([no, lost('silent', 'Ben')], [], names)).toBe('2 teams could not go')
    expect(headline([lost('backup', 'Ana'), no], [], names)).toBe('Ana asks for backup')
    expect(headline([], [], names)).toBeNull()
  })
})
