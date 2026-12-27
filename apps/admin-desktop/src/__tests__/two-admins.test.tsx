import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { askAgency, sendTeams, takeBackRequest, wasSent } from '../data/actions'
import type { Incident, Team } from '../lib/incidents'
import { IncidentWindow, type Question } from '../screens/incidents/IncidentWindow'
import { SosBar } from '../screens/Bars'
import { NextStep } from '../screens/incidents/NextStep'
import { Teams } from '../screens/incidents/Teams'
import RespondersScreen from '../screens/RespondersScreen'
import { NoticeBar, NoticesProvider } from '../ui/Notices'
import { incident, live, person, request, team, TOWN } from './office'

const people = [person('ana'), person('ben'), person('cel')]
vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
let known: Partial<ReturnType<typeof live>> = {}
vi.mock('../data/LiveData', () => ({
  useLive: () => ({ ...live(TOWN, { responders: people, ...known }), ...known }),
}))
vi.mock('../data/useIncident', () => ({
  useTeamsSentTo: () => [],
  useWhereabouts: () => new Map(),
}))
vi.mock('../data/actions', () => ({
  askAgency: vi.fn(() => Promise.resolve()),
  confirmReal: vi.fn(() => Promise.resolve()),
  sendTeams: vi.fn(),
  takeBackRequest: vi.fn(() => Promise.resolve()),
  wasSent: vi.fn(() => Promise.resolve(null)),
}))

beforeEach(() => {
  known = {}
})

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
  const step = (status: string) =>
    page(<NextStep incident={incident({ status })} teams={[]} ask={() => vi.fn()} />)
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

/** One window stays open while someone else changes the incident. */
function open(what: Question, status: string) {
  const at = (change: Partial<Incident>) =>
    page(
      <IncidentWindow
        what={what}
        incident={incident({ isPublic: true, ...change })}
        onClose={onClose}
      />,
    )
  const { rerender } = render(at({ status }))
  expect(screen.getByRole('dialog')).toBeVisible()
  return (change: Partial<Incident>, now: typeof known = {}) => {
    known = now
    rerender(at(change))
  }
}
const onClose = vi.fn()

it.each<[Question, string, Partial<Incident>, typeof known, string]>([
  [
    'notReal',
    'new',
    { status: 'cancelled_false_report' },
    {},
    'It was already marked as not real.',
  ],
  ['notReal', 'new', { status: 'verified' }, {}, 'It was already confirmed as real.'],
  [
    'notReal',
    'new',
    { status: 'assigned' },
    { teams: [team()] },
    'Responder ana was already sent.',
  ],
  ['notReal', 'new', { status: 'verified' }, { requests: [request()] }, 'BFP was already asked.'],
  ['agency', 'new', { status: 'cancelled_false_report' }, {}, 'It was already marked as not real.'],
  ['agency', 'on_scene', { status: 'resolved' }, {}, 'The team already finished.'],
  ['close', 'resolved', { status: 'closed' }, {}, 'It was already closed.'],
  ['reopen', 'closed', { status: 'reopened' }, {}, 'It was already opened again.'],
  ['join', 'new', { mergedInto: 'i2' }, {}, 'It was already joined with another report.'],
  ['offMap', 'verified', { isPublic: false }, {}, 'It was already taken off the citizens’ map.'],
])('closes “%s” (%s) when it became %o', (what, status, change, now, words) => {
  onClose.mockClear()
  const later = open(what, status)
  expect(onClose).not.toHaveBeenCalled()
  later(change, now)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(onClose).toHaveBeenCalled()
  expect(screen.getByText(words)).toBeVisible()
})

it('never asks another agency than the one on the screen', async () => {
  const user = userEvent.setup()
  const later = open('agency', 'verified')
  expect(screen.getByRole('button', { name: 'Ask BFP' })).toBeEnabled()
  later({ status: 'verified' }, { requests: [request()] })
  expect(screen.getByRole('button', { name: 'Ask BFP' })).toBeDisabled()
  expect(screen.getByLabelText('Agency')).toHaveDisplayValue('Bureau of Fire Protection')
  expect(screen.getByText(/BFP was already asked. Wait for their answer/)).toBeVisible()
  await user.selectOptions(screen.getByLabelText('Agency'), 'pnp')
  await user.click(screen.getByRole('button', { name: 'Ask PNP' }))
  expect(askAgency).toHaveBeenCalledExactlyOnceWith('i1', 'pnp', '')
})

it('names whoever would be stopped by closing, and waits a moment for new ones', () => {
  const later = open('close', 'verified')
  later({ status: 'assigned' }, { teams: [team()] })
  expect(screen.getByText('Responder ana was just sent and will be told to stop.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Close incident' })).toHaveAttribute('aria-disabled')
})

it('says it when the team was already stopped', async () => {
  const user = userEvent.setup()
  const list = (teams: Team[]) => page(<Teams teams={teams} incident={incident()} />)
  const { rerender } = render(list([team()]))
  await user.click(screen.getByRole('button', { name: 'Stop this team' }))
  rerender(list([team({ status: 'cancelled' })]))
  expect(await screen.findByText('Responder ana is no longer on this job.')).toBeVisible()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('takes back a request that nobody answered yet', async () => {
  const user = userEvent.setup()
  known = { requests: [request()] }
  render(page(<NextStep incident={incident({ status: 'verified' })} teams={[]} ask={vi.fn()} />))
  await user.click(screen.getByRole('button', { name: /^Take it back/ }))
  expect(takeBackRequest).toHaveBeenCalledWith('q1')
})

it('closes the SOS window when someone else answered it', async () => {
  const user = userEvent.setup()
  const sos = [team({ sosAt: Date.now() })]
  known = { sos }
  const { rerender } = render(page(<SosBar />))
  await user.click(screen.getByRole('button', { name: 'Call and answer' }))
  expect(screen.getByRole('dialog')).toBeVisible()
  known = {}
  rerender(page(<SosBar />))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('The SOS of Responder ana was already answered.')).toBeVisible()
})

it('never turns “Pause the account” into its opposite', async () => {
  const user = userEvent.setup()
  const { rerender } = render(page(<RespondersScreen />))
  await user.click(screen.getByRole('button', { name: 'Account of Responder ana' }))
  known = { responders: [person('ana', { paused: true })] }
  rerender(page(<RespondersScreen />))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('Responder ana is already paused.')).toBeVisible()
})

it('never says that every agency was asked when it does not know them yet', () => {
  known = { agencies: new Map() }
  open('agency', 'verified')
  expect(screen.getByText(/Getting the agencies…/)).toBeVisible()
  expect(screen.queryByText(/already asked/)).toBeNull()
})
