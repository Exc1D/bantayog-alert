import { render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { Choice, Incident, Place } from '../lib/incidents'
import { ChooseTeam, useChoices } from '../screens/incidents/ChooseTeam'
import { incident, live, person, TOWN } from './office'

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
let known: Partial<ReturnType<typeof live>> = {}
vi.mock('../data/LiveData', () => ({ useLive: () => ({ ...live(TOWN, {}), ...known }) }))
let places: Map<string, Place> | undefined
vi.mock('../data/useIncident', () => ({
  useTeamsSentTo: () => [],
  useWhereabouts: () => places,
}))

const choice = (uid: string, change: Partial<Choice> = {}): Choice => ({
  responder: person(uid),
  code: 'BFP',
  fits: true,
  local: true,
  nearest: false,
  ...change,
})
const names = () => screen.getAllByRole('checkbox').map((box) => box.closest('label')?.textContent)

it('does not move anyone while a finger or the keyboard is on the list', async () => {
  const user = userEvent.setup()
  const onPick = vi.fn()
  const list = (choices: Choice[]) => (
    <>
      <ChooseTeam choices={choices} located picked={[]} onPick={onPick} />
      <button type="button">Elsewhere</button>
    </>
  )
  const { rerender } = render(list([choice('ana'), choice('ben')]))
  const ben = screen.getByRole('checkbox', { name: /Responder ben/ })
  await user.hover(ben)
  // The distances arrive: ben is nearer, and someone new is free and nearer still.
  rerender(list([choice('cel', { km: 1, nearest: true }), choice('ben', { km: 2 }), choice('ana')]))
  expect(names()[0]).toContain('Responder ana')
  expect(names()[2]).toContain('Responder cel')
  expect(names()[2]).toContain('Nearest')
  await user.click(ben)
  expect(onPick).toHaveBeenCalledWith(['ben'])

  // Ticked with the keyboard or a finger, the list has the focus and still stays.
  await user.unhover(ben)
  expect(names()[0]).toContain('Responder ana')
  await user.click(screen.getByRole('button', { name: 'Elsewhere' }))
  expect(names()[0]).toContain('Responder cel')
})

it('always shows whoever is ticked, also beyond the first three', () => {
  const all = ['ana', 'ben', 'cel', 'dan', 'eve'].map((uid) => choice(uid))
  render(<ChooseTeam choices={all} located picked={['eve']} onPick={vi.fn()} />)
  expect(names()).toHaveLength(4)
  expect(screen.getByRole('checkbox', { name: /Responder eve/ })).toBeChecked()
  expect(screen.getByRole('button', { name: 'Show 1 more' })).toBeVisible()
})

it('keeps the row of someone who is no longer free, so the next one does not slip under', async () => {
  const user = userEvent.setup()
  const list = (choices: Choice[]) => (
    <ChooseTeam choices={choices} located picked={[]} onPick={vi.fn()} />
  )
  const { rerender } = render(list([choice('ana'), choice('ben')]))
  await user.hover(screen.getByRole('checkbox', { name: /Responder ben/ }))
  rerender(list([choice('ben')]))
  const gone = screen.getByRole('checkbox', { name: /Responder ana/ })
  expect(gone).toBeDisabled()
  expect(names()[0]).toContain('No longer free')
  await user.unhover(gone)
  expect(names()).toHaveLength(1)
})

it('says that a distance is still coming, not that it is unknown', () => {
  const far = [choice('ana')]
  const { rerender } = render(
    <ChooseTeam choices={far} located={false} picked={[]} onPick={vi.fn()} />,
  )
  expect(names()[0]).toContain('Getting the distance…')
  rerender(<ChooseTeam choices={far} located picked={[]} onPick={vi.fn()} />)
  expect(names()[0]).toContain('distance not known')
})

it('does not settle on anyone before the report, the agencies and the distances are in', () => {
  const isSettled = (change: Partial<Incident> = {}) =>
    renderHook(() => useChoices(incident(change))).result.current.located
  places = undefined
  expect(isSettled()).toBe(false)
  places = new Map()
  expect(isSettled()).toBe(true)
  // Half loaded, a report has no place yet. That is not the same as having none.
  const { place: _, ...noPlace } = incident()
  const half = renderHook(() => useChoices({ ...noPlace, partial: true }))
  expect(half.result.current.located).toBe(false)
  places = undefined
  expect(renderHook(() => useChoices(noPlace)).result.current.located).toBe(true)
  known = { agencies: new Map() }
  places = new Map()
  expect(isSettled()).toBe(false)
  known = {}
})
