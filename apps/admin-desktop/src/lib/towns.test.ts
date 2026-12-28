import { expect, it } from 'vitest'
import { toIncident, toTeam } from './incidents'
import { toTowns } from './towns'

const MIN = 60_000
const NOW = 1_800_000_000_000

const daet = (minutes: number, change: Record<string, unknown> = {}, seen = NOW) => {
  const report = {
    status: 'assigned',
    severity: 'low',
    municipalityId: 'daet',
    submittedAt: NOW,
  }
  const teams = [
    toTeam('d1', {
      reportId: 'i1',
      status: 'pending',
      assignedTo: { uid: 'r1', agencyId: 'bfp' },
      dispatchedAt: NOW,
      statusUpdatedAt: NOW,
      acknowledgementDeadlineAt: NOW + 5 * MIN,
      ...change,
    }),
  ]
  const now = NOW + minutes * MIN
  const towns = toTowns(
    { incidents: [toIncident('i1', report)], teams, responders: [] },
    () => ({ teams, requests: [], sos: [] }),
    { level: 'province', now, townsSeen: { daet: seen } },
  )
  const found = towns.find((town) => town.id === 'daet')
  return found && { deciding: found.deciding, stuck: found.stuck.length }
}

it('never hides that a team is late, even while the town may still decide', () => {
  expect(daet(4)).toEqual({ deciding: 0, stuck: 0 })
  expect(daet(6)).toEqual({ deciding: 1, stuck: 0 })
  expect(daet(10)).toEqual({ deciding: 0, stuck: 1 })
})

it('does not wait for the town when the province sent them or the desk is empty', () => {
  expect(daet(6, { sentByProvince: true })).toEqual({ deciding: 0, stuck: 1 })
  expect(daet(6, {}, NOW - 60 * MIN)).toEqual({ deciding: 0, stuck: 1 })
})
