import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { AGENCY, incident, live, MIN, open, person, PROVINCE, request, team, TOWN } from './office'

const data = vi.hoisted<{ live: unknown; actions: Record<string, unknown> }>(() => ({
  live: {},
  actions: {},
}))

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('../data/LiveData', () => ({
  useLive: () => data.live,
  within: () => [],
  DISPATCH_FIELDS: {},
}))
vi.mock('../data/useLiveQuery', () => ({
  useLiveQuery: () => ({ items: [], ready: true, failed: false }),
}))
vi.mock('../data/useTownContact', () => ({
  useTownContact: () => ({ office: '', hotline: '0917 555 0101' }),
}))
vi.mock('../hooks/useReporterContact', () => ({ useReporterContact: () => '+639175550199' }))
vi.mock('../data/useIncident', () => ({
  useIncident: (id: string) =>
    (data.live as ReturnType<typeof live>).incidents.find((one) => one.id === id) ?? null,
  useTeamsSentTo: () => (data.live as ReturnType<typeof live>).teams,
  usePhotos: () => ({ photos: [], failed: false }),
  useWhereabouts: () => new Map(),
  loadHistory: () => Promise.resolve([{ at: Date.now(), kind: 'report', to: 'verified' }]),
}))
vi.mock('../data/actions', () => {
  const ok = () => vi.fn(() => Promise.resolve())
  data.actions = {
    confirmReal: ok(),
    sendTeams: vi.fn((_: string, uids: string[]) => Promise.resolve({ sent: uids, failed: [] })),
    callBack: ok(),
    replaceTeam: ok(),
    askAgency: ok(),
    declineRequest: ok(),
    markNotReal: ok(),
    joinReports: ok(),
    closeIncident: ok(),
    reopenIncident: ok(),
    takeOffMap: ok(),
    showToCitizens: ok(),
    setDuty: ok(),
    pauseAccount: ok(),
    resumeAccount: ok(),
    removeAccount: ok(),
    addResponder: ok(),
  }
  return data.actions
})
// Leaflet needs a real browser; the walk-through in the browser covers the map.
vi.mock('../screens/incidents/IncidentMap', () => ({ default: () => null }))

beforeEach(() => {
  vi.clearAllMocks()
  // The sound itself is tested in useAlarm.test.ts.
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'suspended'
      resume = () => Promise.resolve()
      close = () => Promise.resolve()
    },
  )
  localStorage.clear()
  sessionStorage.clear()
})

const button = (name: RegExp | string) => screen.findByRole('button', { name })

describe('town admin', () => {
  it('confirms and sends in one tap', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    const { user } = open('/incidents/i1')
    await user.click(await button(/^It is real\. Send Responder/))
    await waitFor(() => {
      expect(data.actions.sendTeams).toHaveBeenCalled()
    })
    expect(data.actions.confirmReal).toHaveBeenCalled()
  })

  it('says it is not real only after a reason', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    const { user } = open('/incidents/i1')
    await user.click(await button(/not real/i))
    expect(await screen.findByRole('dialog')).toBeVisible()
    expect(data.actions.markNotReal).not.toHaveBeenCalled()
  })

  it('puts a team that did not answer in front, with a way out', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ status: 'assigned' })],
      teams: [team({ status: 'needs_admin', answerBy: Date.now() - MIN })],
    })
    open('/incidents/i1')
    expect(await button(/Send Responder ben/)).toBeVisible()
  })

  it('can replace or call back a team that is on its way', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ status: 'assigned' })],
      teams: [team({ status: 'en_route' })],
    })
    const { user } = open('/incidents/i1')
    await user.click(await button(/Call back/))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /Call back/ }))
    await waitFor(() => {
      expect(data.actions.callBack).toHaveBeenCalled()
    })
  })

  it('folds look-alikes and joins them together', async () => {
    data.live = live(TOWN, {
      incidents: [incident(), incident({ id: 'i2' }), incident({ id: 'i3' })],
    })
    const { user } = open('/incidents/i1')
    expect(await button(/2 more that may be the same/)).toBeVisible()
    await user.click(await button(/Compare and join/))
    await user.click(await button('Join them'))
    await waitFor(() => {
      expect(data.actions.joinReports).toHaveBeenCalledWith('i1', ['i2', 'i3'])
    })
  })

  it('shows an SOS on every page', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ status: 'on_scene' })],
      teams: [team({ status: 'on_scene', sosAt: Date.now() })],
    })
    open('/responders')
    expect(await screen.findByRole('alert')).toHaveTextContent(/Responder ana is in danger/)
  })

  it('says so when the connection is gone', async () => {
    data.live = live(TOWN, { stale: true })
    open('/incidents')
    expect(await screen.findByText(/No connection/)).toBeVisible()
  })

  it.each(['warnings', 'map', 'posts', 'hotline'])('opens public info: %s', async (tab) => {
    data.live = live(TOWN, { incidents: [incident({ isPublic: true, status: 'verified' })] })
    open(`/public?show=${tab}`)
    expect(await screen.findByRole('heading', { level: 1 })).toBeVisible()
  })

  it('takes a responder off duty', async () => {
    data.live = live(TOWN, {
      responders: [person('ana'), person('cel', { paused: true, active: false })],
    })
    const { user } = open('/responders')
    await user.click(await screen.findByText('Responder ana'))
    expect(await screen.findByText('Responder cel')).toBeVisible()
  })

  it('finds an incident by what the citizen wrote', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    const { user } = open('/responders')
    await user.click(await button(/^Find/))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByRole('combobox'), 'palengke')
    expect((await within(dialog).findAllByText(/Fire/)).length).toBeGreaterThan(0)
  })
})

describe('agency admin', () => {
  it('says yes by sending its own person', async () => {
    data.live = live(AGENCY, { requests: [request()] })
    const { user } = open('/incidents/i1')
    await user.click(await button(/^Yes\. Send Responder/))
    await waitFor(() => {
      expect(data.actions.sendTeams).toHaveBeenCalled()
    })
  })

  it('cannot warn the public', async () => {
    data.live = live(AGENCY, { requests: [request()] })
    open('/incidents')
    expect(await screen.findByText(/Answer now/)).toBeVisible()
    expect(screen.queryByRole('button', { name: /Warn/ })).toBeNull()
  })
})

describe('provincial admin', () => {
  it('puts the town that is falling behind first', async () => {
    data.live = live(PROVINCE, {
      incidents: [
        incident({ townId: 'labo', town: 'Labo', reportedAt: Date.now() - 30 * MIN }),
        incident({ id: 'i2' }),
      ],
    })
    open('/towns')
    expect(await screen.findByText('Labo needs help')).toBeVisible()
    expect((await screen.findAllByRole('listitem'))[0]).toHaveTextContent('Labo')
  })
})
