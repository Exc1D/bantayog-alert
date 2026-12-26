import { expect, it } from 'vitest'
import { toCases, pastWord } from './cases'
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
  expect(only('accepted', 'declined')).toMatchObject({ group: 'answer', lost: true })
})

it('lets it go once the agency said it has nobody else', () => {
  const found = only('declined', 'declined')
  expect(found.group).toBe('past')
  expect(pastWord(found, NOW)).toBe('We said no')
})

it('says when the town closed it', () => {
  expect(pastWord(only('fulfilled'), NOW)).toBe('The town closed this incident')
})
