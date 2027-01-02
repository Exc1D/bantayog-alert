import { describe, expect, it } from 'vitest'
import {
  agencyCode,
  byDanger,
  likelySame,
  rankChoices,
  keepFirst,
  foldSame,
  safeToJoin,
  safeToSuggest,
  requestState,
  toHelpRequest,
  toIncident,
  toResponder,
  toTeam,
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
  photos: [],
  ...change,
})

describe('order and duplicates', () => {
  it('puts trapped, then hurt, then severity, then the longest wait first', () => {
    const list = [
      incident({ id: 'late-low', severity: 'low', reportedAt: NOW - 90 * MIN }),
      incident({ id: 'high', severity: 'high' }),
      incident({ id: 'hurt', severity: 'low', lifeSafety: hurtPeople, reportedAt: NOW - MIN }),
      incident({ id: 'hurt-worse', severity: 'high', lifeSafety: hurtPeople }),
      incident({ id: 'high-older', severity: 'high', reportedAt: NOW - MIN }),
      incident({ id: 'trapped', severity: 'low', lifeSafety: trappedPeople }),
    ]
    expect(list.sort(byDanger).map(({ id }) => id)).toEqual([
      'trapped',
      'hurt-worse',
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
      // Every report from elsewhere has its pin on the middle of the town.
      incident({ id: 'in-doubt', place, doubt: 'town' }),
    ]
    expect(likelySame(one, others)).toEqual([near])
    expect(likelySame({ ...one, doubt: 'town' }, others)).toEqual([])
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

  it('does not suggest someone again who went silent and was replaced', () => {
    const silent = team({ responderUid: 'near', status: 'superseded', wentSilent: true })
    const places = new Map([['near', here]])
    const ranked = rank([person('near'), person('far', { agencyId: 'pnp' })], {
      places,
      teams: [silent],
    })
    expect(ranked.map((c) => [c.responder.uid, c.before])).toEqual([
      ['far', undefined],
      ['near', 'timed_out'],
    ])
    const replaced = team({ responderUid: 'near', status: 'superseded' })
    expect(rank([person('near')], { teams: [replaced] })[0]).not.toHaveProperty('before')
  })

  it('puts someone whose phone is silent and out of sight below a reachable person near by', () => {
    const lost = person('lost', { canReceiveAlerts: false })
    const near = person('near', { agencyId: 'pnp' })
    const places = new Map([['near', here]])
    expect(rank([lost, near], { places })[0]?.responder.uid).toBe('near')
    // One of the two is enough to be found.
    expect(rank([person('lost'), near], { places })[0]?.responder.uid).toBe('lost')
    // Without a sure pin no distance is ever known, which says nothing about a phone.
    const doubt = incident({ place: here, doubt: 'relayed' as never })
    expect(rank([lost, near], { places, incident: doubt })[0]?.responder.uid).toBe('lost')
  })

  it('marks nobody in advance when the first in the list may be far away', () => {
    const away = person('away', { townId: 'capalonga' })
    expect(safeToSuggest(rank([away]))).toBeUndefined()
    expect(safeToSuggest(rank([away, person('home')]))).toBe('home')
    expect(safeToSuggest(rank([away], { places: new Map([['away', here]]) }))).toBe('away')
    const no = team({ responderUid: 'home', status: 'declined' })
    expect(safeToSuggest(rank([person('home')], { teams: [no] }))).toBeUndefined()
  })

  it('puts whoever knows how before a colleague who is a little nearer', () => {
    const near = person('near')
    const swimmer = person('swimmer', { skills: ['water'] })
    const places = new Map([
      ['near', here],
      ['swimmer', { lat: here.lat + 0.03, lng: here.lng }],
    ])
    const first = (type: string) =>
      rank([near, swimmer], { places, incident: incident({ type, place: here }) })[0]?.responder.uid
    expect(first('flood')).toBe('swimmer')
    expect(first('fire')).toBe('near')
    places.set('swimmer', { lat: here.lat + 0.2, lng: here.lng })
    expect(first('flood')).toBe('near')
  })

  it('looks at what somebody can do before the name of their agency', () => {
    const places = new Map([
      ['own', here],
      ['cutter', { lat: here.lat + 0.02, lng: here.lng }],
    ])
    const ranked = rank(
      [
        person('own', { agencyId: 'mdrrmo-daet' }),
        person('cutter', { agencyId: 'bfp', skills: ['tools'] }),
      ],
      { places, incident: incident({ type: 'accident', place: here }) },
    )
    expect(ranked.map(({ responder, fits, canDoIt }) => [responder.uid, fits, canDoIt])).toEqual([
      ['cutter', false, true],
      ['own', true, false],
    ])
  })

  it('puts whoever brings what a team asked for first, and ticks nobody else', () => {
    const rescue = person('rescue', { agencyId: 'mdrrmo-daet', canReceiveAlerts: false })
    const places = new Map([['fire', here]])
    const ambulance = rank([person('fire'), rescue], { places, need: 'Ambulance' })
    expect(ambulance.map(({ responder }) => responder.uid)).toEqual(['rescue', 'fire'])
    // Not everyone at the rescue office comes with the ambulance.
    expect(safeToSuggest(ambulance)).toBeUndefined()
    const nurse = person('nurse', { agencyId: 'mdrrmo-daet', skills: ['medical'] })
    const three = rank([person('fire'), rescue, nurse], { places, need: 'Ambulance' })
    expect(three.map(({ responder }) => responder.uid)).toEqual(['nurse', 'rescue', 'fire'])
    // Somebody who knows first aid may still come without the ambulance.
    expect(safeToSuggest(three)).toBeUndefined()
    expect(safeToSuggest(rank([person('fire')], { places, need: 'Firefighters' }))).toBe('fire')
    expect(safeToSuggest(rank([rescue], { places, need: 'Rescue boat or tools' }))).toBeUndefined()
    const boat = { ...rescue, skills: ['water' as const] }
    expect(safeToSuggest(rank([boat], { places, need: 'Rescue boat or tools' }))).toBeUndefined()
    expect(safeToSuggest(rank([person('fire')], { places, need: 'A crane' }))).toBeUndefined()
    expect(safeToSuggest(rank([person('fire')], { places, need: 'More people' }))).toBe('fire')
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
      { triage: { peopleTrapped: true, peopleInjured: false } },
    )
    expect(read).toMatchObject({
      type: 'flood',
      reportedAt: NOW,
      isPublic: true,
      place: { lat: 14.1, lng: 122.9 },
      lifeSafety: trappedPeople,
    })
  })

  it('says when the pin is not where the people are, and trusts it once the office set it', () => {
    const triage = { locationConfidence: 'manual', reporterOnScene: false }
    const ops = { requiresLocationFollowUp: true, nearestLandmark: 'Tapat ng Shell', triage }
    expect(toIncident('i', { barangayId: 'unknown' }, ops)).toMatchObject({
      doubt: 'town',
      landmark: 'Tapat ng Shell',
      barangay: '',
    })
    expect(toIncident('i', {}, { ...ops, requiresLocationFollowUp: false })).not.toHaveProperty(
      'doubt',
    )
    const copy = { pin: 'caller', landmark: 'Tapat ng Shell', barangayId: 'unknown' }
    const seen = { doubt: 'caller', landmark: 'Tapat ng Shell', barangay: '' }
    expect(toTeam('d', { incident: copy }).incident).toMatchObject(seen)
    expect(toHelpRequest('q', { incident: copy }).incident).toMatchObject(seen)
  })

  it('never calls it less than high danger when someone is trapped', () => {
    const triage = { peopleTrapped: true, peopleInjured: false }
    expect(toIncident('i', { severity: 'low' }, { triage }).severity).toBe('high')
    const incident = { severity: 'low', lifeSafety: trappedPeople }
    expect(toHelpRequest('q', { incident }).incident?.severity).toBe('high')
    expect(toTeam('d', { incident, lifeSafety: trappedPeople }).incident?.severity).toBe('high')
  })

  it('reads an SOS only while nobody has answered it, and hides codes', () => {
    const doc = { sosTriggeredAt: NOW, assignedTo: { uid: 'r1' }, cancelReason: 'admin_error' }
    expect(toTeam('d', { ...doc, sosOpen: true })).toMatchObject({ sosAt: NOW, sosByUid: 'r1' })
    expect(toTeam('d', { ...doc, sosOpen: false }).sosAt).toBeUndefined()
    expect(toTeam('d', doc).note).toBeUndefined()
    expect(toTeam('d', { ...doc, says: { text: 'Road blocked', at: 7 } }).says).toEqual({
      text: 'Road blocked',
      at: 7,
    })
    expect(toTeam('d', doc)).not.toHaveProperty('says')
  })

  it('knows who went silent before they were replaced', () => {
    const doc = { status: 'superseded', acknowledgementDeadlineAt: 100, supersededAt: 101 }
    expect(toTeam('d', doc).wentSilent).toBe(true)
    expect(toTeam('d', { ...doc, supersededAt: 99 })).not.toHaveProperty('wentSilent')
    expect(toTeam('d', { ...doc, acceptedAt: 50 })).not.toHaveProperty('wentSilent')
  })

  it('does not break on a document with nothing in it', () => {
    expect(toIncident('x', {}).type).toBe('other')
    expect(toTeam('x', {}).status).toBe('')
    expect(toResponder('x', {}).name).toBe('Unnamed responder')
  })

  it('knows an account that nobody has used yet', () => {
    const made = { createdAt: NOW, updatedAt: NOW }
    expect(toResponder('x', made).isNew).toBe(true)
    expect(toResponder('x', { ...made, updatedAt: NOW + 1 }).isNew).toBeUndefined()
    expect(toResponder('x', { ...made, hasFcmToken: true }).isNew).toBeUndefined()
    expect(toResponder('x', {}).isNew).toBeUndefined()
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
