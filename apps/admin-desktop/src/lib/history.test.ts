import { expect, it } from 'vitest'
import { historyWords } from './history'

const words = (line: Partial<Parameters<typeof historyWords>[0]>) =>
  historyWords({ at: 1, what: '', ...line }, (id) => id.toUpperCase())

it('says who sent whom', () => {
  const line = { what: 'pending', who: 'Ana Reyes', team: 'Carlo Nieva', agencyId: 'bfp' }
  expect(words(line)).toBe('Ana Reyes sent Carlo Nieva (BFP)')
  const instead = { ...line, what: 'handed_over', insteadOf: 'Ben Fuego' }
  expect(words(instead)).toBe('Ana Reyes sent Carlo Nieva (BFP) in place of Ben Fuego')
})

it('tells a stopped team from a report that was taken back', () => {
  expect(words({ what: 'cancelled', who: 'Ana', team: 'Carlo' })).toBe('Ana stopped Carlo')
  expect(words({ what: 'cancelled' })).toBe('The citizen took it back')
})

it('quotes people, but never a code', () => {
  expect(words({ what: 'declined', team: 'Carlo', reason: 'Truck broke down' })).toBe(
    'Carlo said no: “Truck broke down”',
  )
  expect(words({ what: 'cancelled', who: 'Ana', team: 'Carlo', reason: 'admin_error' })).toBe(
    'Ana stopped Carlo',
  )
  expect(words({ what: 'sos_answered', who: 'Ana', team: 'Carlo', reason: 'safe' })).toBe(
    'Ana answered the SOS of Carlo. They are safe',
  )
})

it('says who wrote down what a team said by radio', () => {
  const line = { what: 'on_scene', who: 'Ana', team: 'Carlo', byRadio: true as const }
  expect(words(line)).toBe('Carlo reached the scene (by radio, written down by Ana)')
  expect(words({ ...line, what: 'team_says', reason: 'The road is blocked' })).toBe(
    'Carlo told us: “The road is blocked” (by radio, written down by Ana)',
  )
})

it('leaves out what nobody needs to read', () => {
  expect(words({ what: 'reindexed' })).toBeNull()
})

it('says what joining reports changed for the people who are going', () => {
  const line = { at: 1, what: 'merge_duplicates', who: 'Ana Reyes', reason: '1' }
  expect(historyWords({ ...line, news: ['trapped', 'place'] }, String)).toBe(
    'Ana Reyes joined other reports into this one. People are trapped now',
  )
  expect(historyWords({ at: 1, what: 'team_told', who: 'Ana Reyes', team: 'Carlo' }, String)).toBe(
    'Ana Reyes told Carlo what changed',
  )
})
