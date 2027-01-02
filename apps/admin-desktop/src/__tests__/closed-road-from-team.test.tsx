import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { changeTownHelp } from '../data/actions'
import { RoadFromTeam } from '../screens/incidents/CloseRoad'
import { NoticesProvider } from '../ui/Notices'
import { AGENCY, live, TOWN } from './office'

const data = vi.hoisted<{ live: unknown; place: unknown }>(() => ({ live: null, place: null }))
vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('../data/LiveData', () => ({ useLive: () => data.live }))
vi.mock('../data/useIncident', () => ({ readPlace: () => Promise.resolve(data.place) }))
vi.mock('../data/useClosedRoads', () => ({ useClosedRoads: () => [] }))
vi.mock('../data/actions', () => ({ changeTownHelp: vi.fn(() => Promise.resolve({ id: 'x' })) }))
vi.mock('../screens/incidents/PlaceMap', () => ({ default: () => null }))

const incident = { townId: 'daet', place: { lat: 14.2, lng: 122.9 } }
const show = (text: string) =>
  render(
    <MemoryRouter>
      <NoticesProvider>
        <RoadFromTeam
          team={{ responderUid: 'ben', says: { text, at: 1 } }}
          name="Ben"
          {...{ incident }}
        />
      </NoticesProvider>
    </MemoryRouter>,
  )
const BLOCKED = 'The road is blocked. We look for another way'
const name = 'Mark this road as closed'

beforeEach(() => {
  vi.clearAllMocks()
  data.live = live(TOWN, {})
  data.place = { lat: 14.13, lng: 122.97, at: Date.now() - 17 * 60_000 }
})

it('closes the road where the team stands', async () => {
  const user = userEvent.setup()
  show(BLOCKED)
  await user.click(screen.getByRole('button', { name }))
  expect(
    await screen.findByText(/^The pin stands where Ben was last seen, 17 min ago/),
  ).toBeVisible()
  await user.type(screen.getByLabelText('Which road or bridge?'), 'Bagasbas bridge')
  await user.click(screen.getByRole('button', { name: 'Close this road' }))
  expect(changeTownHelp).toHaveBeenCalledWith(
    'daet',
    {
      list: 'roads',
      entry: expect.objectContaining({ location: { lat: 14.13, lng: 122.97 } }) as unknown,
    },
    undefined,
  )
})

it('closes nothing until the pin is moved when nobody knows where the team is', async () => {
  const user = userEvent.setup()
  data.place = null
  show(BLOCKED)
  await user.click(screen.getByRole('button', { name }))
  expect(await screen.findByText(/^We do not know where Ben is/)).toBeVisible()
  await user.type(screen.getByLabelText('Which road or bridge?'), 'Bagasbas bridge')
  expect(screen.getByRole('button', { name: 'Close this road' })).toBeDisabled()
})

it('is not there for other words, or for an agency', () => {
  show('It is worse here than reported')
  data.live = live(AGENCY, {})
  show(BLOCKED)
  expect(screen.queryByRole('button', { name })).toBeNull()
})
