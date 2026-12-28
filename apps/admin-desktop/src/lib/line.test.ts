import { expect, it } from 'vitest'
import { isLate, requestState, type HelpRequest, type Team } from './incidents'
import { withLine } from './line'

const team = { status: 'pending', answerBy: 1_000 } as Team
const at = (heardAt: number, down: boolean) =>
  withLine([team], ({ answerBy }) => answerBy, { heardAt, down })[0] ?? team

it('calls a team late only when an answer would have arrived', () => {
  expect(isLate(at(900, false), 1_100)).toBe(false)
  expect(isLate(at(1_050, false), 1_100)).toBe(true)
  // Without a line it still needs a person, who is told that nobody knows.
  expect(at(900, true).unheard).toBe('lost')
  expect(isLate(at(900, true), 1_100)).toBe(true)
  // They were silent before the line died. That stays true.
  expect(at(1_050, true).unheard).toBeUndefined()
})

it('ends a request to an agency by the same rule', () => {
  const request = { status: 'pending', expiresAt: 1_000 } as HelpRequest
  expect(requestState({ ...request, unheard: 'checking' }, 1_100)).toBe('pending')
  expect(requestState(request, 1_100)).toBe('expired')
})
