import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { Choice } from '../lib/incidents'
import { ChooseTeam } from '../screens/incidents/ChooseTeam'
import { live, person, TOWN } from './office'

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('../data/LiveData', () => ({ useLive: () => live(TOWN, {}) }))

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
      <ChooseTeam choices={choices} picked={[]} onPick={onPick} />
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
