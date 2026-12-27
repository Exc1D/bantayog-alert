import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { sendTeams, wasSent } from '../data/actions'
import type { Team } from '../lib/incidents'
import { NextStep } from '../screens/incidents/NextStep'
import { Teams } from '../screens/incidents/Teams'
import { NoticeBar, NoticesProvider } from '../ui/Notices'
import { incident, live, person, team, TOWN } from './office'

const people = [person('ana'), person('ben'), person('cel')]
vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('../data/LiveData', () => ({ useLive: () => live(TOWN, { responders: people }) }))
vi.mock('../data/useIncident', () => ({
  useTeamsSentTo: () => [],
  useWhereabouts: () => new Map(),
}))
vi.mock('../data/actions', () => ({
  confirmReal: vi.fn(() => Promise.resolve()),
  sendTeams: vi.fn(),
  wasSent: vi.fn(() => Promise.resolve(null)),
}))

const page = (what: ReactNode) => (
  <MemoryRouter>
    <NoticesProvider>
      {what}
      <NoticeBar />
    </NoticesProvider>
  </MemoryRouter>
)

it('closes the window when someone else already replaced them, and says who goes', async () => {
  const user = userEvent.setup()
  const list = (teams: Team[]) => page(<Teams teams={teams} incident={incident()} />)
  const { rerender } = render(list([team()]))
  await user.click(screen.getByRole('button', { name: 'Replace' }))
  expect(screen.getByRole('dialog')).toBeVisible()
  const next = { responderUid: 'ben', agencyId: 'bfp' }
  rerender(
    list([
      team({ status: 'superseded', replacedBy: next }),
      team({ dispatchId: 'd2', responderUid: 'ben' }),
    ]),
  )
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  expect(screen.getByText('Responder ben is going in place of Responder ana.')).toBeVisible()
})

it('keeps every tick when the connection was lost while sending', async () => {
  const user = userEvent.setup()
  const lost = ['ben', 'cel'].map((uid) => ({ uid, incidentId: 'i1', idempotencyKey: 'k' }))
  vi.mocked(sendTeams).mockResolvedValue({ sent: [], failed: [], unknown: lost })
  const step = (status: string) => page(<NextStep incident={incident({ status })} teams={[]} />)
  const { rerender } = render(step('new'))
  const list = within(screen.getByRole('region', { name: 'Next step' }))
  await user.click(list.getByRole('checkbox', { name: /Responder ana/ }))
  await user.click(list.getByRole('checkbox', { name: /Responder ben/ }))
  await user.click(list.getByRole('checkbox', { name: /Responder cel/ }))
  await user.click(screen.getByRole('button', { name: /^It is real\. Send Responder ben and/ }))
  // Confirming went through, so this is the next step already.
  rerender(step('verified'))
  await waitFor(() => {
    expect(wasSent).toHaveBeenCalled()
  })
  expect(
    await screen.findByRole('button', { name: 'Send Responder ben and Responder cel' }),
  ).toBeEnabled()
})
