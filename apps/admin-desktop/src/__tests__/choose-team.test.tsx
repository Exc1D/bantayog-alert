import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Choice, Incident, Place } from '../lib/incidents'
import { ChooseTeam, useChoices } from '../screens/incidents/ChooseTeam'
import { incident, live, person, TOWN } from './office'

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
let known: Partial<ReturnType<typeof live>> = {}
vi.mock('../data/LiveData', () => ({ useLive: () => ({ ...live(TOWN, {}), ...known }) }))
const roads = vi.hoisted<{ now: unknown[]; asked: string[] }>(() => ({ now: [], asked: [] }))
vi.mock('../data/useClosedRoads', () => ({
  useClosedRoads: (towns: string[]) => {
    roads.asked = towns
    return roads.now
  },
}))
let places: Map<string, Place> | undefined
vi.mock('../data/useIncident', () => ({
  useTeamsSentTo: () => [],
  useWhereabouts: () => places,
}))

const choice = (uid: string, change: Partial<Choice> = {}): Choice => ({
  responder: person(uid),
  code: 'BFP',
  fits: true,
  canDoIt: false,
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

describe('when the distances come', () => {
  const onPick = vi.fn()
  const list = (uids: string[], located: boolean) => (
    <ChooseTeam
      choices={uids.map((uid) => choice(uid))}
      located={located}
      picked={[]}
      onPick={onPick}
    />
  )
  const boxOf = (uid: string) => screen.getByRole('checkbox', { name: new RegExp(uid) })

  it('takes the right order, also with the focus on the list already', () => {
    const { rerender } = render(list(['far', 'near'], false))
    act(() => {
      boxOf('far').focus()
    })
    rerender(list(['near', 'far'], true))
    expect(names()[0]).toContain('near')
    // From here on it stays.
    rerender(list(['far', 'near'], true))
    expect(names()[0]).toContain('near')
  })

  it('takes no tick that was meant for the row that stood there', () => {
    vi.useFakeTimers()
    const { rerender } = render(list(['far', 'near'], false))
    rerender(list(['near', 'far'], true))
    fireEvent.click(boxOf('near'))
    expect(onPick).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(600)
    })
    fireEvent.click(boxOf('near'))
    expect(onPick).toHaveBeenCalledWith(['near'])
    vi.useRealTimers()
  })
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

it('names the roads near the way in every town, and how sure that is', () => {
  const at = (lat: number) => ({ location: { lat, lng: 122.9 } })
  const now = Date.now()
  roads.now = [
    { ...at(14.16), id: 'a', name: 'Labo bridge', state: 'closed', updatedAt: now },
    { ...at(14.19), id: 'b', name: 'River road', state: 'trucks', updatedAt: now },
    { ...at(14.2), id: 'c', name: 'Old road', state: 'closed', updatedAt: now - 20 * 3_600_000 },
  ]
  known = { responders: [person('ana'), person('ben')] }
  places = new Map([['ana', { lat: 14.1, lng: 122.9 }]])
  const here: Incident = { ...incident(), place: { lat: 14.2, lng: 122.9 } }
  const { result } = renderHook(() => useChoices(here))
  const of = (uid: string) =>
    result.current.choices.find(({ responder }) => responder.uid === uid)?.closedRoads
  expect(roads.asked).toHaveLength(12)
  expect(of('ana')).toEqual({
    near: 'way',
    // The nearest to the place first: it holds up everybody.
    names: ['Old road (closed 20 hr ago, ask)', 'River road (only trucks)', 'Labo bridge (closed)'],
  })
  // Nobody knows where ben is. Silence would read as "the way is free".
  expect(of('ben')).toEqual({ near: 'place', names: ['Old road (closed 20 hr ago, ask)'] })
})

it('says once which roads hold up everybody, and on each row only what is different', async () => {
  const user = userEvent.setup()
  const on = (...names: string[]) => ({ closedRoads: { near: 'way' as const, names } })
  const same = ['A', 'B', 'C', 'D']
  const all = [choice('ana', on(...same)), choice('ben', on(...same, 'E'))]
  render(<ChooseTeam choices={all} located picked={[]} onPick={vi.fn()} />)
  const line = screen.getByText('For all of them. Near the way: A, B and 2 more')
  expect(screen.getByText('C')).not.toBeVisible()
  await user.click(line)
  expect(screen.getByText('C')).toBeVisible()
  expect(names()[0]).not.toContain('Near the way')
  expect(names()[1]).toContain('Near the way: E')
})
