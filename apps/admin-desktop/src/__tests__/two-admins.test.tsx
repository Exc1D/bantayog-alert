import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { askAgency, pauseAccount, sendTeams, takeBackRequest, wasSent } from '../data/actions'
import type { Incident, Team } from '../lib/incidents'
import { IncidentWindow, type Question } from '../screens/incidents/IncidentWindow'
import { SosBar } from '../screens/Bars'
import { OfficeContext } from '../screens/office'
import { NextStep } from '../screens/incidents/NextStep'
import { Teams } from '../screens/incidents/Teams'
import PublicScreen from '../screens/PublicScreen'
import RespondersScreen from '../screens/RespondersScreen'
import { callables } from '../services/callables'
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
  answerSos: vi.fn(),
  askAgency: vi.fn(() => Promise.resolve()),
  confirmReal: vi.fn(() => Promise.resolve()),
  pauseAccount: vi.fn(),
  removeAccount: vi.fn(),
  resumeAccount: vi.fn(),
  sendTeams: vi.fn(),
  takeBackRequest: vi.fn(() => Promise.resolve()),
  wasSent: vi.fn(() => Promise.resolve(null)),
}))

const OLD = { office: 'Daet MDRRMO', hotline: '0917 555 0101', shelters: [], numbers: [] }
let contact = OLD
vi.mock('../data/useTownInfo', () => ({ useTownInfo: () => contact }))
vi.mock('../data/useClosedRoads', () => ({ useClosedRoads: () => [] }))
vi.mock('../data/useLiveQuery', () => ({ useLiveQuery: () => ({ items: [], ready: true }) }))
vi.mock('../services/callables', () => ({ callables: { updateMunicipalityContact: vi.fn() } }))

beforeEach(() => {
  known = {}
  contact = OLD
})
const noAnswer = () =>
  Promise.reject(Object.assign(new Error('internal'), { code: 'functions/internal' }))

const office = { warnPublic: vi.fn(), markSeen: vi.fn(), isSeen: () => false, seeSos: vi.fn() }
const page = (what: ReactNode, at = '/') => (
  <MemoryRouter initialEntries={[at]}>
    <NoticesProvider>
      <OfficeContext.Provider value={office}>
        {what}
        <NoticeBar />
      </OfficeContext.Provider>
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

it('keeps the phone numbers in sight until it is known who was reached', async () => {
  const user = userEvent.setup()
  const lost = { uid: 'ana', incidentId: 'i1', idempotencyKey: 'k' }
  vi.mocked(sendTeams).mockResolvedValue({ sent: [], failed: [], unknown: [lost] })
  let answer: (id: string | null) => void = () => undefined
  vi.mocked(wasSent).mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve
    }),
  )
  render(
    page(<NextStep incident={incident({ status: 'verified' })} teams={[]} ask={() => vi.fn()} />),
  )
  await user.click(screen.getByRole('button', { name: 'Send Responder ana' }))
  const unsure = await screen.findByText('We do not know if this went out. Call Responder ana.')
  expect(unsure).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Send Responder ana' })).toBeNull()
  act(() => {
    answer(null)
  })
  expect(await screen.findByRole('button', { name: 'Send Responder ana' })).toBeEnabled()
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

it('never lets an answer to one SOS close the next one', async () => {
  const user = userEvent.setup()
  known = { sos: [team({ sosAt: 5 })] }
  const { rerender } = render(page(<SosBar />))
  await user.click(screen.getByRole('button', { name: 'Call and answer' }))
  expect(office.seeSos).toHaveBeenCalledWith([expect.objectContaining({ sosAt: 5 })])
  known = { sos: [team({ sosAt: 9 })] }
  rerender(page(<SosBar />))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('Responder ana pressed SOS again. Call them now.')).toBeVisible()
})

it('keeps one bar when many press SOS: whoever nobody has seen comes first', async () => {
  const user = userEvent.setup()
  const sosOf = (responderUid: string, sosAt: number, change = {}) =>
    team({ dispatchId: `d-${responderUid}`, responderUid, sosAt, ...change })
  known = { sos: [sosOf('ana', 1, { sosSeen: true }), sosOf('ben', 9), sosOf('cel', 5)] }
  const { rerender } = render(page(<SosBar />))
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  expect(screen.getByRole('alert')).toHaveTextContent('SOS: Responder cel is in danger')
  vi.mocked(office.seeSos).mockClear()
  await user.click(screen.getByRole('button', { name: '2 more in danger' }))
  const rows = within(screen.getByRole('dialog', { name: '3 responders are in danger' }))
  const listed = () =>
    rows.getAllByRole('listitem').map((row) => /Responder (\w{3})/.exec(row.textContent)?.[1])
  expect(listed()).toEqual(['cel', 'ben', 'ana'])
  expect(rows.getAllByText('Nobody has seen it yet.')).toHaveLength(2)
  // Another office answers one, and one more presses. No name moves under the finger.
  known = {
    sos: [
      ...[sosOf('dan', 2), sosOf('ana', 1, { sosSeen: true })],
      ...[sosOf('ben', 9), sosOf('cel', 5, { sosSeen: true })],
    ],
  }
  rerender(page(<SosBar />))
  expect(listed()).toHaveLength(4)
  expect(listed().slice(0, 3)).toEqual(['cel', 'ben', 'ana'])
  expect(rows.getAllByText('An office has seen it.')).toHaveLength(2)
  // Somebody who is safe keeps the place, so the next name does not move up.
  known = { sos: [sosOf('dan', 2), sosOf('ana', 1, { sosSeen: true }), sosOf('ben', 9)] }
  rerender(page(<SosBar />))
  expect(listed()).toHaveLength(4)
  expect(rows.getAllByRole('listitem')[0]).toHaveTextContent('The SOS is answered.')
  // Their phone says "the office has seen it". A name in a list is not that yet.
  expect(office.seeSos).not.toHaveBeenCalled()
  await user.click(rows.getByRole('button', { name: 'Call and answer Responder ben' }))
  expect(office.seeSos).toHaveBeenCalledWith([expect.objectContaining({ responderUid: 'ben' })])
  expect(screen.getByRole('dialog', { name: 'Is Responder ben safe?' })).toBeVisible()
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

it('does not call your own pause someone else’s when only the answer was lost', async () => {
  const user = userEvent.setup()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.mocked(pauseAccount).mockImplementation(noAnswer)
  const { rerender } = render(page(<RespondersScreen />))
  await user.click(screen.getByRole('button', { name: 'Account of Responder ana' }))
  await user.click(screen.getByRole('button', { name: 'Pause the account' }))
  known = { responders: [person('ana', { paused: true })] }
  rerender(page(<RespondersScreen />))
  expect(await screen.findByText('Responder ana is paused.')).toBeVisible()
})

describe('the hotline', () => {
  const HOTLINE = '/public?show=hotline'
  const start = async () => {
    const user = userEvent.setup()
    const { rerender } = render(page(<PublicScreen />, HOTLINE))
    await user.click(screen.getByRole('button', { name: /the hotline of Daet/ }))
    const change = (now: Partial<typeof OLD>) => {
      contact = { ...OLD, ...now }
      rerender(page(<PublicScreen />, HOTLINE))
    }
    return { user, change }
  }

  it('closes an old window when someone else saved a newer number', async () => {
    const { change } = await start()
    change({ hotline: '0917 555 9999' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(
      screen.getByText('The hotline was just changed to 0917 555 9999. Look at it first.'),
    ).toBeVisible()
  })

  it('tells the server which number was on the screen', async () => {
    vi.mocked(callables.updateMunicipalityContact).mockResolvedValue({} as never)
    const { user } = await start()
    await user.clear(screen.getByLabelText(/^Number/))
    await user.type(screen.getByLabelText(/^Number/), '0917 555 9999')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(callables.updateMunicipalityContact).toHaveBeenCalledWith({
      municipalityId: 'daet',
      mdrrmoLabel: 'Daet MDRRMO',
      mdrrmoHotline: '0917 555 9999',
      seen: { mdrrmoLabel: 'Daet MDRRMO', mdrrmoHotline: '0917 555 0101' },
    })
    expect(await screen.findByText('Saved. Citizens see it now.')).toBeVisible()
  })
})

it('never says that every agency was asked when it does not know them yet', () => {
  known = { agencies: new Map() }
  open('agency', 'verified')
  expect(screen.getByText(/Getting the agencies…/)).toBeVisible()
  expect(screen.queryByText(/already asked/)).toBeNull()
})
