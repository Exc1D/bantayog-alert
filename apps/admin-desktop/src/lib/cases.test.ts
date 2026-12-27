import { describe, expect, it } from 'vitest'
import { needsSomeone, toCases, pastWord } from './cases'
import { toHelpRequest, toTeam } from './incidents'

const NOW = 1_800_000_000_000
const MIN = 60_000

const request = (status: string) =>
  toHelpRequest('q1', {
    reportId: 'i1',
    municipalityId: 'daet',
    agencyId: 'bfp',
    status,
    createdAt: NOW,
    expiresAt: NOW + 30 * MIN,
    ...(status === 'declined' && { respondedAt: NOW + 2 * MIN }),
  })
const team = (status: string) =>
  toTeam('d1', {
    reportId: 'i1',
    status,
    assignedTo: { uid: 'r1', agencyId: 'bfp' },
    dispatchedAt: NOW,
    statusUpdatedAt: NOW + MIN,
  })
const only = (requestStatus: string, teamStatus?: string) => {
  const about = {
    requests: [request(requestStatus)],
    teams: teamStatus ? [team(teamStatus)] : [],
    sos: [],
  }
  const [found] = toCases(['i1'], () => about, NOW + 2 * MIN)
  if (!found) throw new Error('no case')
  return found
}

it('puts a promise nobody is keeping back at the top', () => {
  expect(only('pending').group).toBe('answer')
  expect(only('accepted', 'en_route').group).toBe('moving')
  expect(only('accepted', 'declined')).toMatchObject({
    group: 'answer',
    troubles: [{ kind: 'said_no' }],
  })
})

it('has to call its own team when they do not know yet', () => {
  const news = { ...team('en_route'), tell: { at: NOW, what: ['trapped' as const] } }
  const about = { requests: [request('accepted')], teams: [news], sos: [] }
  const [found] = toCases(['i1'], () => about, NOW + 2 * MIN)
  expect(found).toMatchObject({ group: 'answer', troubles: [{ kind: 'tell' }] })
  expect(found && needsSomeone(found)).toEqual([])
})

it('lets it go once the agency said it has nobody else', () => {
  const found = only('declined', 'declined')
  expect(found.group).toBe('past')
  expect(pastWord(found, NOW)).toBe('We said no')
})

it('says when the town closed it', () => {
  expect(pastWord(only('fulfilled'), NOW)).toBe('The town closed this incident')
})

describe('its own team, sent by the town without asking', () => {
  const sent = (change: Record<string, unknown>, minutes = 6) => {
    const doc = {
      reportId: 'i1',
      status: 'pending',
      assignedTo: { uid: 'r1', agencyId: 'bfp' },
      dispatchedAt: NOW,
      statusUpdatedAt: NOW,
      acknowledgementDeadlineAt: NOW + 5 * MIN,
      ...change,
    }
    const own = toTeam('d1', doc)
    const about = { requests: [], teams: [own], sos: own.sosAt ? [own] : [] }
    return toCases(['i1'], () => about, NOW + minutes * MIN)[0]?.group
  }

  it('needs an answer the moment it is late, says no or is in danger', () => {
    expect(sent({}, 4)).toBe('moving')
    expect(sent({}, 6)).toBe('answer')
    expect(sent({ status: 'declined' })).toBe('answer')
    expect(sent({ status: 'on_scene', sosOpen: true, sosTriggeredAt: NOW })).toBe('answer')
  })

  it('is over once someone else was sent, or after a day', () => {
    expect(sent({ status: 'declined', movedOnAt: NOW + MIN })).toBe('past')
    expect(sent({ status: 'declined' }, 25 * 60)).toBeUndefined()
  })
})

it('says when the town took its request back', () => {
  expect(only('withdrawn').group).toBe('past')
  expect(pastWord(only('withdrawn'), NOW)).toBe('The town took this request back')
})
