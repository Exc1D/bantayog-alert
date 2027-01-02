import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { WarnDialog } from '../screens/WarnDialog'
import { NoticesProvider } from '../ui/Notices'
import { live, TOWN } from './office'

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('../data/LiveData', () => ({ useLive: () => live(TOWN, {}) }))
vi.mock('../data/useClosedRoads', () => ({ useClosedRoads: () => [] }))
vi.mock('../screens/incidents/PickPlace', () => ({ PickPlace: () => null }))
const declareAlert = vi.hoisted(() => vi.fn(() => Promise.resolve({ rang: true })))
vi.mock('../services/callables', () => ({ callables: { declareAlert } }))

async function warn(kind: string) {
  const onClose = vi.fn()
  render(
    <MemoryRouter>
      <NoticesProvider>
        <WarnDialog about={{}} onClose={onClose} />
      </NoticesProvider>
    </MemoryRouter>,
  )
  const user = userEvent.setup()
  await user.selectOptions(screen.getByLabelText('What is it about?'), kind)
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Take another road.' } })
  return { user, onClose }
}
const send = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Next: read it once more' }))
  await user.click(screen.getByRole('button', { name: 'Send the warning now' }))
}

it('asks to mark the road too, with the name that was just written', async () => {
  const { user, onClose } = await warn('road_closure')
  expect(screen.getByText(/This does not put it on the map/)).toBeVisible()
  await user.type(screen.getByLabelText('Which road or bridge?'), 'Gaboc bridge')
  await send(user)
  expect(await screen.findByText(/The warning is sent\. Now show where it is/)).toBeVisible()
  expect(screen.getByDisplayValue('Gaboc bridge')).toBeVisible()
  expect(declareAlert).toHaveBeenCalledOnce()
  expect(onClose).not.toHaveBeenCalled()
  // "Go back" would sound as if the warning could be taken back.
  await user.click(screen.getByRole('button', { name: 'Not now' }))
  expect(onClose).toHaveBeenCalledOnce()
})

it('just closes after a warning about anything else', async () => {
  const { user, onClose } = await warn('flood_advisory')
  await send(user)
  await vi.waitFor(() => {
    expect(onClose).toHaveBeenCalled()
  })
})
