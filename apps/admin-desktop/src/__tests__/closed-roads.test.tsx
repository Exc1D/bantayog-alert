import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import type { ClosedRoad } from '@bantayog/shared-validators'
import { changeTownHelp } from '../data/actions'
import { Roads } from '../screens/public/Roads'
import { NoticeBar, NoticesProvider } from '../ui/Notices'
import { live, TOWN } from './office'

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('../data/LiveData', () => ({ useLive: () => live(TOWN, {}) }))
vi.mock('../data/actions', () => ({ changeTownHelp: vi.fn(() => Promise.resolve({ id: 'x' })) }))
vi.mock('../screens/incidents/PlaceMap', () => ({
  default: ({ onMove }: { onMove: (place: { lat: number; lng: number }) => void }) => (
    <button
      type="button"
      onClick={() => {
        onMove({ lat: 14.13, lng: 122.97 })
      }}
    >
      Move it
    </button>
  ),
}))

const bridge: ClosedRoad = {
  ...{ id: 'b', name: 'Bagasbas bridge', state: 'closed', note: 'Water over it' },
  ...{ location: { lat: 14.13, lng: 122.97 }, updatedAt: Date.now() },
}
let roads: ClosedRoad[]
vi.mock('../data/useTownInfo', () => ({
  useTownInfo: () => ({ office: '', hotline: '', shelters: [], numbers: [], roads }),
}))

const user = userEvent.setup()
const button = (name: RegExp | string) => screen.getByRole('button', { name })
const show = () =>
  render(
    <MemoryRouter>
      <NoticesProvider>
        <Roads />
        <NoticeBar />
      </NoticesProvider>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  roads = []
})

it('closes a road once it has a name and a place on the map', async () => {
  show()
  expect(screen.getByText('No road is marked as closed.')).toBeVisible()
  await user.click(button(/^Close a road/))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Which road or bridge?'), 'Bagasbas bridge')
  expect(dialog.getByRole('button', { name: 'Close this road' })).toBeDisabled()
  await user.click(dialog.getByRole('button', { name: 'Move it' }))
  await user.click(dialog.getByRole('button', { name: 'Close this road' }))
  const entry = { name: 'Bagasbas bridge', state: 'closed', location: bridge.location }
  expect(changeTownHelp).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    { list: 'roads', entry },
    undefined,
  )
})

it('says that a road near this pin is marked already', async () => {
  roads = [bridge]
  show()
  await user.click(button(/^Close a road/))
  await user.click(button('Move it'))
  expect(screen.getByText(/^Bagasbas bridge is already marked here/)).toBeVisible()
})

it('opens a road again only after a second press', async () => {
  roads = [bridge]
  show()
  await user.click(button('It is open again: Bagasbas bridge'))
  expect(changeTownHelp).not.toHaveBeenCalled()
  await user.click(button('Yes, everybody gets through'))
  expect(changeTownHelp).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    { list: 'roads', entry: null },
    bridge,
  )
})

it('asks after half a day whether it is still so', async () => {
  const old = { ...bridge, updatedAt: Date.now() - 13 * 3_600_000 }
  roads = [old]
  show()
  expect(screen.getByText('Is this still so?')).toBeVisible()
  await user.click(button('It is still so: Bagasbas bridge'))
  const { id: _, updatedAt: __, ...entry } = old
  expect(changeTownHelp).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    { list: 'roads', entry },
    old,
  )
})
