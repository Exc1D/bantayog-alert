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

it('leaves out what nobody needs to read', () => {
  expect(words({ what: 'reindexed' })).toBeNull()
})
