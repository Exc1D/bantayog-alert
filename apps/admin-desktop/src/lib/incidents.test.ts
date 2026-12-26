import { describe, expect, it } from 'vitest'
import {
  agencyCode,
  alarmKeys,
  byDanger,
  groupOf,
  likelySame,
  problemWith,
  rankChoices,
  keepFirst,
  foldSame,
  safeToJoin,
  requestState,
  toIncident,
  toResponder,
  toTeam,
  wantsBackup,
  type Agency,
  type Incident,
  type Responder,
  type Team,
} from './incidents'

const MIN = 60_000
const NOW = 1_800_000_000_000
const trappedPeople = { trapped: true, injured: false }
const hurtPeople = { trapped: false, injured: true }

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
  isPublic: false,
  ...change,
})

const team = (change: Partial<Team> = {}): Team => ({
  dispatchId: 'd1',
  incidentId: 'i1',
  status: 'pending',
  responderUid: 'r1',
  agencyId: 'bfp',
  sentAt: NOW,
  answerBy: NOW + 5 * MIN,
  alertReached: true,
  ...change,
})

const person = (uid: string, change: Partial<Responder> = {}): Responder => ({
  uid,
  name: uid,
  agencyId: 'bfp',
  townId: 'daet',
  availability: 'available',
  active: true,
  paused: false,
  canReceiveAlerts: true,
  lastSeenAt: NOW,
  skills: [],
  ...change,
})

describe('which group an incident is in', () => {
  it.each([
    ['new', [], 'check'],
    ['awaiting_verify', [], 'check'],
    ['verified', [], 'send'],
    ['assigned', [team()], 'moving'],
    ['on_scene', [team({ status: 'on_scene' })], 'moving'],
    ['resolved', [team({ status: 'resolved' })], 'close'],
    ['closed', [], 'done'],
    ['cancelled_false_report', [], 'done'],
  ])('%s', (status, teams, group) => {
    expect(groupOf(incident({ status }), teams)).toBe(group)
  })

  it('goes back to needing a team when everyone said no, whatever the report says', () => {
    expect(groupOf(incident({ status: 'assigned' }), [team({ status: 'declined' })])).toBe('send')
  })
})

describe('what is wrong', () => {
  it('waits longer for small things than for people in danger', () => {
    const at = (minutes: number) => NOW + minutes * MIN
    const trapped = incident({ severity: 'low', lifeSafety: trappedPeople })
    expect(problemWith(trapped, [], at(2))).toBeNull()
    expect(problemWith(trapped, [], at(3))).toBe('Still not checked')
    expect(problemWith(incident({ severity: 'low' }), [], at(59))).toBeNull()
    expect(problemWith(incident({ severity: 'low' }), [], at(60))).toBe('Still not checked')
  })

  it('says why the last team is not going', () => {
    const open = incident({ status: 'verified' })
    expect(problemWith(open, [team({ status: 'declined' })], NOW)).toBe('The team said no')
    expect(problemWith(open, [team({ status: 'needs_admin' })], NOW)).toBe('Nobody answered')
    expect(problemWith(open, [team({ status: 'unable_to_complete' })], NOW)).toBe(
      'The team could not finish',
    )
  })

  it('puts SOS before backup, and backup before a late answer', () => {
    const moving = incident({ status: 'assigned' })
    const late = team({ answerBy: NOW - 1 })
    const backup = team({ status: 'on_scene', backupAt: NOW })
    const sos = team({ status: 'on_scene', sosAt: NOW })
    expect(problemWith(moving, [late, backup, sos], NOW)).toBe('Responder pressed SOS')
    expect(problemWith(moving, [late, backup], NOW)).toBe('Team asks for backup')
    expect(problemWith(moving, [late], NOW)).toBe('No answer from the team')
  })

  it('stops asking for backup once someone was sent after the call', () => {
    const asking = team({ status: 'on_scene', backupAt: NOW })
    const before = team({ dispatchId: 'd2', sentAt: NOW - MIN })
    const after = team({ dispatchId: 'd3', sentAt: NOW + MIN })
    expect(wantsBackup(asking, [asking, before])).toBe(true)
    expect(wantsBackup(asking, [asking, after])).toBe(false)
  })
})

describe('what rings', () => {
  it('rings in the town at once, and in the province only when the town is late', () => {
    const urgent = incident({ lifeSafety: trappedPeople })
    expect(alarmKeys(urgent, [], NOW, 'town')).toEqual(['i1'])
    expect(alarmKeys(urgent, [], NOW, 'province')).toEqual([])
    expect(alarmKeys(urgent, [], NOW + 4 * MIN, 'province')).toEqual([])
    expect(alarmKeys(urgent, [], NOW + 8 * MIN, 'province')).toEqual(['i1:Still not checked'])
  })

  it('rings again when a new thing goes wrong with an incident already seen', () => {
    const moving = incident({ status: 'on_scene', severity: 'low' })
    const sos = team({ status: 'on_scene', sosAt: NOW })
    expect(alarmKeys(moving, [sos], NOW, 'town')).toEqual(['i1:Responder pressed SOS'])
  })

  it('tells the province about an SOS at once', () => {
    const sos = team({ status: 'on_scene', sosAt: NOW })
    expect(alarmKeys(incident({ status: 'on_scene' }), [sos], NOW, 'province')).toHaveLength(1)
  })
})

describe('order and duplicates', () => {
  it('puts trapped, then hurt, then severity, then the longest wait first', () => {
    const list = [
      incident({ id: 'late-low', severity: 'low', reportedAt: NOW - 90 * MIN }),
      incident({ id: 'high', severity: 'high' }),
      incident({ id: 'hurt', severity: 'low', lifeSafety: hurtPeople }),
      incident({ id: 'high-older', severity: 'high', reportedAt: NOW - MIN }),
      incident({ id: 'trapped', severity: 'low', lifeSafety: trappedPeople }),
    ]
    expect(list.sort(byDanger).map(({ id }) => id)).toEqual([
      'trapped',
      'hurt',
      'high-older',
      'high',
      'late-low',
    ])
  })

  it('suggests only the same kind of incident, close by, around the same time', () => {
    const place = { lat: 14.11, lng: 122.95 }
    const one = incident({ place })
    const near = incident({ id: 'near', place: { lat: 14.112, lng: 122.95 } })
    const others = [
      one,
      near,
      incident({ id: 'far', place: { lat: 14.15, lng: 122.95 } }),
      incident({ id: 'other-type', type: 'flood', place }),
      incident({ id: 'old', place, reportedAt: NOW - 121 * MIN }),
      incident({ id: 'no-place' }),
      incident({ id: 'closed', place, status: 'closed' }),
    ]
    expect(likelySame(one, others)).toEqual([near])
  })

  it('keeps the report a team is going to, else the most dangerous one', () => {
    const calm = incident({ id: 'calm' })
    const trapped = incident({ id: 'trapped', lifeSafety: trappedPeople })
    expect(keepFirst([calm, trapped], () => [])[0]).toBe(trapped)
    expect(keepFirst([trapped, calm], (id) => (id === 'calm' ? [team()] : []))[0]).toBe(calm)
  })

  it('never ticks two reports with people in danger by itself', () => {
    const calm = incident({ id: 'calm' })
    const a = incident({ id: 'a', lifeSafety: trappedPeople })
    const b = incident({ id: 'b', lifeSafety: trappedPeople })
    expect(safeToJoin(calm, [a, b])).toEqual([a])
    expect(safeToJoin(a, [b, calm])).toEqual([calm])
  })

  it('folds look-alikes under one card, but never people in danger', () => {
    const place = { lat: 14.11, lng: 122.95 }
    const at = (id: string, more: Partial<Incident> = {}) => incident({ id, place, ...more })
    const list = [
      at('trapped', { lifeSafety: trappedPeople }),
      at('trapped-next-door', { lifeSafety: trappedPeople }),
      at('smoke-1'),
      at('smoke-2'),
      at('flood', { type: 'flood' }),
    ]
    const folded = foldSame(list)
    expect(folded.map(({ first, same }) => [first.id, same.map(({ id }) => id)])).toEqual([
      ['trapped', ['smoke-1', 'smoke-2']],
      ['trapped-next-door', []],
      ['flood', []],
    ])
    expect(folded.flatMap(({ first, same }) => [first, ...same])).toHaveLength(list.length)
  })
})

describe('who should go', () => {
  const agencies = new Map<string, Agency>([
    ['bfp', { id: 'bfp', name: 'Bureau of Fire Protection', code: 'BFP' }],
    ['pnp', { id: 'pnp', name: 'Philippine National Police', code: 'PNP' }],
    ['mdrrmo-daet', { id: 'mdrrmo-daet', name: 'Daet MDRRMO', code: 'OTHER' }],
  ])
  const here = { lat: 14.11, lng: 122.95 }
  const rank = (responders: Responder[], more: Partial<Parameters<typeof rankChoices>[0]> = {}) =>
    rankChoices({
      incident: incident({ place: here }),
      responders,
      teams: [],
      agencies,
      places: new Map(),
      now: NOW,
      ...more,
    })

  it('puts the right agency before a closer one', () => {
    const places = new Map([['police', here]])
    const ranked = rank([person('police', { agencyId: 'pnp' }), person('fire')], { places })
    expect(ranked.map((c) => [c.responder.uid, c.fits])).toEqual([
      ['fire', true],
      ['police', false],
    ])
  })

  it('leaves out people who are off duty, paused, or already on a call', () => {
    const ranked = rank(
      [
        person('off', { availability: 'off_duty' }),
        person('paused', { active: false, paused: true }),
        person('out'),
        person('free'),
      ],
      { teams: [team({ incidentId: 'other', responderUid: 'out' })] },
    )
    expect(ranked.map((c) => c.responder.uid)).toEqual(['free'])
  })

  it('puts people who already said no to this incident last, and says so', () => {
    const ranked = rank([person('a-no'), person('b-new')], {
      teams: [team({ responderUid: 'a-no', status: 'declined' })],
    })
    expect(ranked.map((c) => [c.responder.uid, c.before])).toEqual([
      ['b-new', undefined],
      ['a-no', 'declined'],
    ])
  })

  it('names agencies the way people say them', () => {
    expect(agencyCode(agencies.get('bfp'), 'bfp')).toBe('BFP')
    expect(agencyCode(agencies.get('mdrrmo-daet'), 'mdrrmo-daet')).toBe('MDRRMO')
    expect(agencyCode(undefined, 'coast-guard')).toBe('COAST-GUARD')
  })
})

describe('reading what the server stored', () => {
  it('reads a citizen report, which has no createdAt', () => {
    const read = toIncident(
      'i9',
      {
        reportType: 'flood',
        severity: 'high',
        status: 'new',
        municipalityId: 'daet',
        municipalityLabel: 'Daet',
        barangayId: 'Bagasbas',
        submittedAt: NOW,
        publicLocation: { lat: 14.1, lng: 122.9 },
        visibilityClass: 'public_alertable',
      },
      { peopleTrapped: true, peopleInjured: false },
    )
    expect(read).toMatchObject({
      type: 'flood',
      reportedAt: NOW,
      isPublic: true,
      place: { lat: 14.1, lng: 122.9 },
      lifeSafety: trappedPeople,
    })
  })

  it('does not break on a document with nothing in it', () => {
    expect(toIncident('x', {}).type).toBe('other')
    expect(toTeam('x', {}).status).toBe('')
    expect(toResponder('x', {}).name).toBe('Unnamed responder')
  })

  it('calls a request nobody answered in time expired', () => {
    const request = {
      id: 'q',
      incidentId: 'i1',
      townId: 'daet',
      agencyId: 'bfp',
      status: 'pending',
      message: '',
      createdAt: NOW,
      expiresAt: NOW + MIN,
    }
    expect(requestState(request, NOW)).toBe('pending')
    expect(requestState(request, NOW + MIN)).toBe('expired')
    expect(requestState({ ...request, status: 'accepted' }, NOW + MIN)).toBe('accepted')
  })
})
