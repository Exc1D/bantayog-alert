import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Shelter, TownNumber } from '@bantayog/shared-validators'
import { changeTownHelp } from '../data/actions'
import { Numbers } from '../screens/public/Numbers'
import { Shelters } from '../screens/public/Shelters'
import { NoticeBar, NoticesProvider } from '../ui/Notices'
import { live, TOWN } from './office'

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('../data/LiveData', () => ({ useLive: () => live(TOWN, {}) }))
vi.mock('../data/actions', () => ({ changeTownHelp: vi.fn(() => Promise.resolve({ id: 'x' })) }))
vi.mock('../screens/incidents/PlaceMap', () => ({ default: () => null }))

const gym: Shelter = {
  ...{ id: 'gym', name: 'Daet Gym', state: 'ready', barangay: 'Lag-on', note: 'Pets too' },
  ...{ location: { lat: 14.1, lng: 122.9 }, updatedAt: 5 },
}
const police: TownNumber = { id: 'pnp', name: 'Daet Police', phone: '(054) 440-1111', updatedAt: 7 }
let info: { office: string; hotline: string; shelters: Shelter[]; numbers: TownNumber[] }
vi.mock('../data/useTownInfo', () => ({ useTownInfo: () => info }))

beforeEach(() => {
  vi.clearAllMocks()
  info = { office: '', hotline: '', shelters: [gym], numbers: [police] }
})

const page = (what: 'shelters' | 'numbers') => (
  <MemoryRouter>
    <NoticesProvider>
      {what === 'shelters' ? <Shelters /> : <Numbers />}
      <NoticeBar />
    </NoticesProvider>
  </MemoryRouter>
)
const button = (name: RegExp | string) => screen.getByRole('button', { name })

it('opens a place with one press and keeps everything else about it', async () => {
  const user = userEvent.setup()
  render(page('shelters'))
  await user.click(button('Open it: Daet Gym'))
  const { id: _, updatedAt: __, ...rest } = gym
  expect(changeTownHelp).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    { list: 'shelters', entry: { ...rest, state: 'open' } },
    gym,
  )
})

it('asks where a new place is before it can be saved', async () => {
  const user = userEvent.setup()
  render(page('shelters'))
  await user.click(button(/^Add a place/))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Name'), 'Town Hall')
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  expect(dialog.getByText(/^Say where/)).toBeVisible()
  await user.type(dialog.getByLabelText('What is near it?'), 'Beside the plaza')
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  expect(changeTownHelp).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    {
      list: 'shelters',
      entry: { name: 'Town Hall', state: 'ready', landmark: 'Beside the plaza' },
    },
    undefined,
  )
})

it('asks once more before a place disappears from every phone', async () => {
  const user = userEvent.setup()
  render(page('shelters'))
  await user.click(button('Change Daet Gym'))
  await user.click(button('Take it off the list'))
  expect(changeTownHelp).not.toHaveBeenCalled()
  await user.click(button('Yes, take it off the list'))
  expect(changeTownHelp).toHaveBeenCalledWith(
    expect.any(String),
    { list: 'shelters', entry: null },
    gym,
  )
})

it('closes the window when somebody else changed the same place', async () => {
  const user = userEvent.setup()
  const { rerender } = render(page('shelters'))
  await user.click(button('Change Daet Gym'))
  info = { ...info, shelters: [{ ...gym, state: 'full', updatedAt: 9 }] }
  rerender(page('shelters'))
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  expect(screen.getByText('Somebody just changed it. Look at it first.')).toBeVisible()
})

it('takes only a full phone number', async () => {
  const user = userEvent.setup()
  render(page('numbers'))
  expect(screen.getByText('(054) 440-1111')).toBeVisible()
  await user.click(button(/^Add police, fire or a hospital/))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Who answers?'), 'Daet Fire Station')
  await user.type(dialog.getByLabelText('Number'), '12')
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  await user.type(dialog.getByLabelText('Number'), '3-4567 890')
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  expect(changeTownHelp).toHaveBeenCalledWith(
    expect.any(String),
    { list: 'numbers', entry: { name: 'Daet Fire Station', phone: '123-4567 890' } },
    undefined,
  )
})

it('asks after some hours whether a place is still open, and says so again with one press', async () => {
  const user = userEvent.setup()
  const open: Shelter = { ...gym, state: 'open', updatedAt: Date.now() - 60_000 }
  info = { ...info, shelters: [open] }
  const { unmount } = render(page('shelters'))
  expect(screen.queryByRole('button', { name: /still open/ })).toBeNull()
  unmount()
  const old = { ...open, updatedAt: Date.now() - 7 * 3_600_000 }
  info = { ...info, shelters: [old] }
  render(page('shelters'))
  await user.click(button('It is still open: Daet Gym'))
  const { id: _, updatedAt: __, ...rest } = old
  expect(changeTownHelp).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    { list: 'shelters', entry: rest },
    old,
  )
})

it('asks before the only open place closes, and keeps the list still', async () => {
  const user = userEvent.setup()
  const school: Shelter = { ...gym, id: 's', name: 'School', state: 'full' }
  info = { ...info, shelters: [{ ...gym, state: 'open', updatedAt: Date.now() }, school] }
  const { rerender } = render(page('shelters'))
  await user.click(button('Close it: Daet Gym'))
  expect(changeTownHelp).not.toHaveBeenCalled()
  const dialog = within(screen.getByRole('dialog', { name: /only open place in Daet/ }))
  await user.click(dialog.getByRole('button', { name: 'Yes, close it' }))
  expect(changeTownHelp).toHaveBeenCalledOnce()
  expect(await screen.findByText(/^Daet Gym: everybody sees that it is not open/)).toBeVisible()

  info = { ...info, shelters: [{ ...school, state: 'open' }, gym] }
  rerender(page('shelters'))
  const names = screen.getAllByRole('listitem').map((item) => item.textContent)
  expect(names[0]).toContain('Daet Gym')
})
