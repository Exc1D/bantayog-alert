import { describe, expect, it } from 'vitest'
import type { HelpRequest, Incident, Team } from './incidents'
import { alarmKeys, lookAt, type Around } from './troubles'

const MIN = 60_000
const NOW = 1_800_000_000_000
const trapped = { trapped: true, injured: false }

const incident = (change: Partial<Incident> = {}): Incident => ({
  id: 'i1',
  type: 'fire',
  severity: 'medium',
  status: 'new',
  townId: 'daet',
  town: 'Daet',
  barangay: 'Barangay II',
  description: '',
  reportedAt: NOW,
  changedAt: NOW,
  isPublic: false,
  ...change,
})

const team = (change: Partial<Team> = {}): Team => ({
  dispatchId: 'd1',
  incidentId: 'i1',
  status: 'pending',
  responderUid: 'r1',
  agencyId: 'bfp',
  townId: 'daet',
  sentAt: NOW,
  changedAt: NOW,
  answerBy: NOW + 5 * MIN,
  alertReached: true,
  photos: [],
  ...change,
})

const request = (change: Partial<HelpRequest> = {}): HelpRequest => ({
  id: 'q1',
  incidentId: 'i1',
  townId: 'daet',
  agencyId: 'bfp',
  status: 'pending',
  message: '',
  createdAt: NOW,
  expiresAt: NOW + 30 * MIN,
  ...change,
})

const around = (change: Partial<Around>): Around => ({
  teams: [],
  requests: [],
  sos: [],
  ...change,
})
const sent = (status: string, about: Partial<Around> = {}, minutes = 1) =>
  lookAt(incident({ status, severity: 'low' }), around(about), NOW + minutes * MIN)
const kinds = (about: Partial<Around>, minutes = 1) =>
  sent('assigned', about, minutes).troubles.map(({ kind }) => kind)

describe('which group an incident is in', () => {
  it.each([
    ['new', [], 'check'],
    ['awaiting_verify', [], 'check'],
    ['verified', [], 'send'],
    ['assigned', [team()], 'moving'],
    ['on_scene', [team({ status: 'on_scene' })], 'moving'],
    ['resolved', [team({ status: 'resolved' })], 'close'],
  ])('%s', (status, teams, group) => {
    expect(sent(status, { teams }).group).toBe(group)
  })

  it('moves to the top as soon as something goes wrong', () => {
    expect(sent('assigned', { teams: [team({ status: 'declined' })] }).group).toBe('act')
    expect(sent('assigned', { requests: [request({ status: 'declined' })] }).group).toBe('act')
  })

  it('says at once that nobody was sent to people in danger, and later for the rest', () => {
    const real = { status: 'verified', lifeSafety: trapped }
    const none = around({})
    expect(lookAt(incident(real), none, NOW).troubles[0]?.kind).toBe('no_team')
    expect(sent('verified', {}, 59).troubles).toEqual([])
    expect(sent('verified', {}, 60).troubles[0]?.kind).toBe('no_team')
    // Counted from the moment it was confirmed, not from the first call.
    const late = incident({ status: 'verified', changedAt: NOW + 10 * MIN })
    expect(lookAt(late, none, NOW + 20 * MIN).troubles).toEqual([])
  })

  it('does not call it unsent while an agency still has time to answer', () => {
    const asked = around({ requests: [request()] })
    const real = incident({ status: 'verified', lifeSafety: trapped })
    expect(lookAt(real, asked, NOW + MIN).group).toBe('send')
  })
})

describe('one team fails while another works', () => {
  const going = team({ dispatchId: 'd2', status: 'en_route', sentAt: NOW - MIN })
  const no = team({ status: 'declined', changedAt: NOW })

  it('is never hidden by the team that is still going', () => {
    expect(kinds({ teams: [going, no] })).toEqual(['said_no'])
  })

  it('ends when someone was sent after it, an agency was asked, or staff said enough', () => {
    const after = team({ dispatchId: 'd3', sentAt: NOW + 1 })
    expect(kinds({ teams: [going, no, after] })).toEqual([])
    expect(kinds({ teams: [going, no], requests: [request({ createdAt: NOW + 1 })] })).toEqual([])
    expect(kinds({ teams: [going, { ...no, handledAt: NOW + 1 }] })).toEqual([])
  })

  it('comes back when the next one says no too', () => {
    const second = team({
      dispatchId: 'd3',
      sentAt: NOW + 1,
      changedAt: NOW + 2,
      status: 'declined',
    })
    expect(kinds({ teams: [no, second] })).toEqual(['said_no'])
  })

  it('counts a team as silent the moment its time is up', () => {
    expect(kinds({ teams: [team()] }, 4)).toEqual([])
    expect(kinds({ teams: [team()] }, 6)).toEqual(['silent'])
  })

  it('does not count a team that was stopped', () => {
    expect(kinds({ teams: [going, team({ status: 'cancelled' })] })).toEqual([])
  })
})

describe('agencies', () => {
  it('counts a request that was taken back as never asked', () => {
    const back = request({ createdAt: NOW + 1, status: 'withdrawn' })
    expect(kinds({ requests: [back] }, 31)).toEqual([])
    expect(kinds({ teams: [team({ status: 'declined' })], requests: [back] }, 1)).toEqual([
      'said_no',
    ])
  })

  it('says when an agency refused or let the time run out', () => {
    const no = request({ status: 'declined', answeredAt: NOW + MIN })
    expect(kinds({ requests: [no] }, 2)).toEqual(['agency_no'])
    expect(kinds({ requests: [request()] }, 31)).toEqual(['agency_silent'])
    expect(kinds({ requests: [{ ...no, handledAt: NOW + 2 * MIN }] }, 3)).toEqual([])
  })

  it('does not trust a yes whose team could not go', () => {
    const yes = request({ status: 'accepted' })
    const no = team({ status: 'declined', changedAt: NOW + MIN })
    expect(kinds({ requests: [yes], teams: [no] }, 2)).toEqual(['said_no'])
  })
})

describe('SOS and backup', () => {
  const sos = team({ status: 'cancelled', sosAt: NOW })

  it('keeps an SOS first, even after the team was stopped or the report closed', () => {
    const backup = team({ status: 'on_scene', backupAt: NOW })
    expect(kinds({ teams: [backup], sos: [sos] })).toEqual(['sos', 'backup'])
    expect(sent('closed', { sos: [sos] }).group).toBe('act')
  })

  it('keeps a call for backup that came with "done", or after the end', () => {
    const ended = (status: string, minutes: number) =>
      team({ status, sentAt: NOW - 60 * MIN, backupAt: NOW + minutes * MIN })
    expect(sent('resolved', { teams: [ended('resolved', -2)] }).group).toBe('act')
    expect(sent('resolved', { teams: [ended('resolved', -30)] }).group).toBe('close')
    expect(sent('closed', { teams: [ended('resolved', 1)] }).group).toBe('act')
    // The incident was closed after they asked: whoever closed it knew.
    expect(sent('closed', { teams: [ended('resolved', -2)] }).troubles).toEqual([])
    // Called off while they stood there without signal.
    expect(kinds({ teams: [ended('cancelled', 1)] })).toEqual(['backup'])
    expect(kinds({ teams: [ended('cancelled', -1)] })).toEqual([])
  })

  it('keeps what a team told after its job was called off, until someone deals with it', () => {
    const told = {
      ...{ status: 'cancelled', sentAt: NOW - 60 * MIN, changedAt: NOW - MIN },
      told: { at: NOW, words: ['More people here'] },
    }
    expect(kinds({ teams: [team(told)] })).toEqual(['late_word'])
    // Told while it was still their job, and then the job ended.
    expect(kinds({ teams: [team({ ...told, changedAt: NOW + 1 })] })).toEqual([])
    expect(kinds({ teams: [team({ ...told, handledAt: NOW + 1 })] })).toEqual([])
  })

  it('still shows what a team asked for after it had to leave', () => {
    const left = team({
      ...{ status: 'unable_to_complete', sentAt: NOW - 60 * MIN },
      ...{ backupAt: NOW - 30 * MIN, changedAt: NOW },
    })
    expect(kinds({ teams: [left] })).toEqual(['backup', 'could_not_finish'])
    const next = team({ dispatchId: 'd2', sentAt: NOW + 1 })
    expect(kinds({ teams: [left, next] })).toEqual([])
  })

  it('ends a call for backup once someone was sent after it', () => {
    const asking = team({ status: 'on_scene', backupAt: NOW })
    expect(kinds({ teams: [asking, team({ dispatchId: 'd2', sentAt: NOW - MIN })] })).toEqual([
      'backup',
    ])
    expect(kinds({ teams: [asking, team({ dispatchId: 'd2', sentAt: NOW + 1 })] })).toEqual([])
  })
})

describe('what rings', () => {
  const rings = (
    one: Incident,
    about: Partial<Around>,
    minutes: number,
    level: 'town' | 'province',
    townsSeen: Record<string, number> = { daet: NOW },
  ) => {
    const now = NOW + minutes * MIN
    return alarmKeys(one, lookAt(one, around(about), now), { level, now, townsSeen })
  }

  it('rings in the town at once, and in the province only when the town is late', () => {
    const urgent = incident({ lifeSafety: trapped })
    expect(rings(urgent, {}, 0, 'town')).toEqual(['i1'])
    const big = incident({ severity: 'high' })
    expect(rings(big, {}, 9, 'province')).toEqual([])
    expect(rings(big, {}, 10, 'province')).toEqual(['i1:unchecked'])
  })

  it('does not make the province wait when lives are at risk or nobody is at the desk', () => {
    const urgent = incident({ lifeSafety: trapped })
    expect(rings(urgent, {}, 2, 'province')).toEqual([])
    expect(rings(urgent, {}, 3, 'province')).toEqual(['i1:unchecked'])
    const no = { teams: [team({ status: 'declined', changedAt: NOW })] }
    const small = incident({ status: 'assigned', severity: 'low' })
    expect(rings(small, no, 1, 'province')).toEqual([])
    expect(rings(small, no, 1, 'province', {})).toHaveLength(1)
    expect(rings(small, no, 1, 'province', { daet: NOW - 20 * MIN })).toHaveLength(1)
  })

  it('does not wait for details that cannot come, because lives may be at risk', () => {
    const half = incident({ status: 'assigned', partial: true })
    const about = around({ teams: [team({ status: 'declined', changedAt: NOW })] })
    const told = (watch: { lost?: boolean }) =>
      alarmKeys(half, lookAt(half, about, NOW + MIN), {
        ...{ level: 'province', now: NOW + MIN, townsSeen: { daet: NOW } },
        ...watch,
      })
    // With a line they are here in a moment.
    expect(told({})).toEqual([])
    expect(told({ lost: true })).toHaveLength(1)
  })

  it('tells the province at once about someone the province sent', () => {
    const silent = team({ sentByProvince: true, answerBy: NOW })
    const small = incident({ status: 'assigned', severity: 'low' })
    expect(rings(small, { teams: [silent] }, 1, 'province')).toHaveLength(1)
  })

  it('rings again for each new thing that goes wrong', () => {
    const moving = incident({ status: 'on_scene', severity: 'low' })
    const first = team({ status: 'declined' })
    const second = team({
      dispatchId: 'd2',
      status: 'declined',
      sentAt: NOW + 1,
      changedAt: NOW + 2,
    })
    const one = rings(moving, { teams: [first] }, 1, 'town')
    const two = rings(moving, { teams: [first, second] }, 1, 'town')
    expect(one).toHaveLength(1)
    expect(two).toHaveLength(1)
    expect(two).not.toEqual(one)
  })

  it('tells the province about an SOS at once', () => {
    const sos = team({ status: 'on_scene', sosAt: NOW })
    expect(rings(incident({ status: 'on_scene' }), { sos: [sos] }, 0, 'province')).toHaveLength(1)
  })
})

describe('news from a team that is going', () => {
  const told = { at: NOW, words: ['We cannot find the place'] }
  const lost = team({ status: 'en_route', told })

  it('is on top of the list until somebody reacts, also after more were sent', () => {
    const more = team({ dispatchId: 'd2', status: 'accepted', sentAt: NOW + 30_000 })
    expect(sent('en_route', { teams: [lost] }).group).toBe('act')
    expect(kinds({ teams: [lost, more] })).toEqual(['told'])
    expect(kinds({ teams: [team({ status: 'en_route' })] })).toEqual([])
  })

  it('rings at once', () => {
    const look = sent('en_route', { teams: [lost] })
    expect(alarmKeys(incident({ status: 'en_route' }), look, { level: 'town', now: NOW })).toEqual([
      `i1:told:${String(NOW)}`,
    ])
  })
})

describe('news for a team that is going', () => {
  const news = team({ status: 'en_route', tell: { at: NOW, what: ['trapped'] } })
  const look = (about: Partial<Around>, minutes = 1) => sent('en_route', about, minutes)

  it('stays at the top of the list, also after someone else was sent', () => {
    const more = team({ dispatchId: 'd2', status: 'accepted', sentAt: NOW + 30_000 })
    expect(kinds({ teams: [news, more] })).toEqual(['tell'])
    expect(look({ teams: [news] }).group).toBe('act')
  })

  it('is over when the team is', () => {
    expect(kinds({ teams: [{ ...news, status: 'resolved' }] })).not.toContain('tell')
  })

  it('rings only when nobody has called them for a while', () => {
    const rings = (minutes: number) =>
      alarmKeys(incident({ status: 'en_route' }), look({ teams: [news] }, minutes), {
        level: 'town',
        now: NOW + minutes * MIN,
      })
    expect(rings(1)).toEqual([])
    expect(rings(2)).toEqual([`i1:tell:${String(NOW)}`])
  })
})

describe('help from the province', () => {
  const ask = { need: 'boat' as const, at: NOW }
  const ofUs = { status: 'verified', provinceAsks: [ask], isAskedOfUs: true as const }
  const look = (change: Partial<Incident>, about: Partial<Around> = {}, minutes = 1) =>
    lookAt(incident(change), around(about), NOW + minutes * MIN)
  const said = (...given: Parameters<typeof look>) =>
    look(...given)
      .troubles.filter(({ need }) => need !== undefined)
      .map(({ kind }) => kind)

  it('rings at the province at once, until somebody there says what they do', () => {
    expect(said(ofUs)).toEqual(['town_asks'])
    const one = incident(ofUs)
    const watch = { level: 'province' as const, now: NOW + MIN, townsSeen: { daet: NOW } }
    expect(alarmKeys(one, look(ofUs), watch)).toEqual([`i1:town_asks:${String(NOW)}`])
    expect(said({ ...ofUs, provinceAsks: [{ ...ask, answer: 'helps' }] })).toEqual([])
    // Whoever they sent can still say no, and may not bring a boat.
    expect(said(ofUs, { teams: [team({ sentAt: NOW + 1, sentByProvince: true })] })).toEqual([
      'town_asks',
    ])
    expect(said({ ...ofUs, status: 'closed' })).toEqual([])
  })

  it('rings there again when the town needs it no more', () => {
    const over = { ...ask, answer: 'helps' as const, withdrawnAt: NOW + 1 }
    expect(said({ ...ofUs, provinceAsks: [over] })).toEqual(['town_done'])
    expect(said({ status: 'verified', provinceAsks: [over] })).toEqual([])
  })

  it('never hides a responder who pressed SOS', () => {
    const sos = team({ status: 'on_scene', sosAt: NOW })
    expect(look(ofUs, { teams: [sos], sos: [sos] }).troubles.map(({ kind }) => kind)).toEqual([
      'sos',
      'town_asks',
    ])
  })

  it('tells the town when nothing will come, or when nobody answers', () => {
    const own = (answer?: 'helps' | 'cannot', minutes = 1) =>
      said(
        { status: 'verified', provinceAsks: [{ ...ask, ...(answer && { answer }) }] },
        {},
        minutes,
      )
    expect([own(), own('helps'), own('cannot')]).toEqual([[], [], ['province_no']])
    expect([own(undefined, 5), own('helps', 5)]).toEqual([['province_silent'], []])
  })
})
