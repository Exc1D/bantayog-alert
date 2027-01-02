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
  helpTitle,
  peopleAtRisk,
  phoneNumber,
  placeLine,
  whereLine,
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
    const limited = (retryAfterSeconds: number) =>
      failure(
        Object.assign(new Error('rate limit exceeded'), {
          ...{ code: 'functions/resource-exhausted', details: { retryAfterSeconds } },
        }),
      )
    expect(limited(200)).toContain('Try again in 4 minutes.')
    expect(limited(40)).toContain('Try again in 40 seconds.')
  })

  it('never says “try again” when the incident is not what it was', () => {
    const refused = (message: string) =>
      failure(Object.assign(new Error(message), { code: 'functions/failed-precondition' }))
    for (const message of [
      'Cannot ask for help on a cancelled_false_report report',
      'reopenReport requires status closed or cancelled_false_report (got: reopened)',
      'invalid transition',
    ]) {
      expect(refused(message)).toBe('Someone else just changed this. Check it again.')
    }
    expect(refused('This request is already withdrawn')).toContain('took this request back')
  })

  it('gives the landmark when there is no barangay', () => {
    const at = { town: 'Daet', landmark: 'Shell' }
    expect(placeLine({ ...at, barangay: '' })).toBe('Near Shell, Daet')
    expect(placeLine({ ...at, barangay: 'Bagasbas' })).toBe('Bagasbas, Daet')
    expect(placeLine({ barangay: '', town: '' })).toBe('Place not known')
    expect(whereLine({ ...at, barangay: '' })).toBe('near Shell, Daet')
    expect(whereLine({ ...at, barangay: 'Bagasbas' })).toBe('at Bagasbas, Daet')
  })

  it('says of each person what happened, never only that a team could not go', () => {
    const names = {
      team: ({ responderUid }: { responderUid: string }) => responderUid,
      agency: () => 'BFP',
    }
    const team = (responderUid: string) => ({ responderUid, agencyId: 'bfp' }) as Team
    const lost = (kind: TroubleKind, who: string): Trouble => ({ kind, at: 1, team: team(who) })
    const no = lost('said_no', 'Ana')
    const silent = (...who: string[]) => who.map((one) => lost('silent', one))
    expect(headline([no], names)).toBe('Ana said no')
    expect(headline(silent('Ana', 'Ben'), names)).toBe('Ana and Ben did not answer')
    expect(headline([no, ...silent('Ben')], names)).toBe('Ana said no. Ben did not answer')
    expect(headline(silent('A', 'B', 'C'), names)).toBe('A, B and C did not answer')
    expect(headline(silent('A', 'B', 'C', 'D'), names)).toBe('4 people did not answer')
    expect(headline([lost('backup', 'Ana'), no], names)).toBe('Ana needs more help. Ana said no')
    // News for one team never covers up another that did not answer.
    const tell = (who: string): Trouble => ({
      ...lost('tell', who),
      team: { ...team(who), tell: { at: 1, what: ['trapped', 'place'] } },
    })
    expect(headline([...silent('Ben'), tell('Ana'), tell('Cruz')], names)).toBe(
      'Ben did not answer. Tell Ana and Cruz: people are trapped now',
    )
    expect(headline([lost('sos', 'Ana'), tell('Ana')], names)).toBe(
      'Ana pressed SOS. Tell Ana: people are trapped now',
    )
    expect(headline([], names)).toBeNull()

    // The answer may be there without us knowing.
    const unheard = silent('Ben', 'Carlo').map((one) => ({
      ...one,
      ...(one.team && { team: { ...one.team, unheard: 'lost' as const } }),
    }))
    const known = 'We do not know if Ben and Carlo answered. Call them'
    expect(headline(unheard, names)).toBe(known)
    expect(helpTitle(unheard, names)).toBe(known)
    expect(headline([...silent('Ana'), ...unheard], names)).toBe(`Ana did not answer. ${known}`)
  })
})
