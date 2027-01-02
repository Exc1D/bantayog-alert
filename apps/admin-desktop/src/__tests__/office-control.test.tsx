import type { AskedPerson } from '../lib/asked-all'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toTimeField } from '../lib/declare-alert-form'
import { historyWords } from '../lib/history'
import { AGENCY, incident, live, open, PROVINCE, team, TOWN } from './office'

const data = vi.hoisted<{
  live: unknown
  lists: Record<string, [string, object][]>
  citizen: object
  caller: { value: string | null; before: string[] }
  isOffline: boolean
  /** By the number in `where`. */
  reportsOf: Record<string, Record<string, object>>
}>(() => ({
  caller: { value: null, before: [] },
  isOffline: false,
  reportsOf: {},
  live: {},
  citizen: {},
  lists: {},
}))
const call = vi.hoisted(() => vi.fn<(name: string, payload: unknown) => Promise<unknown>>())

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('firebase/functions', () => ({
  httpsCallable: (_: unknown, name: string) => (payload: unknown) =>
    call(name, payload).then((result) => ({ data: result })),
}))
vi.mock('firebase/firestore', async (actual) => ({
  ...(await actual<typeof import('firebase/firestore')>()),
  ...{
    collection: vi.fn(),
    query: (...parts: unknown[]) => parts,
    where: (...is: unknown[]) => is,
    or: vi.fn(),
    doc: (...path: unknown[]) => path.at(-1),
  },
  getDoc: () => Promise.resolve({ data: () => data.citizen }),
  getDocsFromServer: (parts: unknown[]) => {
    const phone = (parts[1] as string[])[2] ?? ''
    if (data.isOffline) return Promise.reject(new Error('offline'))
    return Promise.resolve({
      docs: Object.keys(data.reportsOf[phone] ?? {})
        .filter((id) => !id.startsWith('kept'))
        .map((id) => ({ id })),
    })
  },
  getDocFromServer: (id: string) => {
    const doc = Object.assign({}, ...Object.values(data.reportsOf))[id] as object | undefined
    return Promise.resolve({ exists: () => doc !== undefined, data: () => doc })
  },
}))
vi.mock('firebase/auth', () => ({ multiFactor: () => ({ enrolledFactors: [{}] }) }))
vi.mock('@bantayog/shared-ui', () => ({
  useAuth: () => ({ user: null, signOut: () => Promise.resolve() }),
}))
vi.mock('../data/LiveData', () => ({
  useLive: () => data.live,
  within: () => [],
  DISPATCH_FIELDS: {},
}))
vi.mock('../data/usePhonesThatRing', () => ({
  usePhonesReady: () => ({ value: { towns: { daet: 134, basud: 0 }, anywhere: 2 } }),
  usePhonesThatRing: () => 136,
}))
vi.mock('../screens/CallTown', () => ({ CallTown: () => null }))
vi.mock('../data/useClosedRoads', () => ({ useClosedRoads: () => [] }))
vi.mock('../data/useLiveQuery', () => ({
  useLiveQuery: (key: string, _: unknown, to: (id: string, doc: object) => unknown) => ({
    items: (data.lists[key] ?? []).map(([id, doc]) => to(id, doc)),
    ready: true,
    failed: false,
  }),
}))
vi.mock('../data/useIncident', () => ({
  useIncident: (id: string) =>
    (data.live as ReturnType<typeof live>).incidents.find((one) => one.id === id) ?? null,
  useTeamsSentTo: () => (data.live as ReturnType<typeof live>).teams,
  usePhotos: () => ({ value: [] }),
  useWhereabouts: () => new Map(),
  useJoined: () => [],
}))
vi.mock('../hooks/useReporterContact', () => ({
  useReporterContact: () => data.caller,
}))
vi.mock('../screens/incidents/IncidentMap', () => ({ default: () => null }))
vi.mock('../screens/incidents/PlaceMap', () => ({
  default: ({ onMove }: { onMove: (place: { lat: number; lng: number }) => void }) => (
    <button
      type="button"
      onClick={() => {
        onMove({ lat: 14.12, lng: 122.96 })
      }}
    >
      Drag the map
    </button>
  ),
}))

const MIN = 60_000
const button = (name: string | RegExp) => screen.findByRole('button', { name })
const sent = (name: string) => call.mock.calls.filter(([one]) => one === name).map(([, x]) => x)

afterEach(() => {
  vi.useRealTimers()
})

beforeEach(() => {
  call.mockReset().mockResolvedValue({ reportId: 'i1' })
  data.lists = {}
  data.reportsOf = {}
  data.isOffline = false
  data.caller = { value: '+639171234567', before: [] }
  sessionStorage.clear()
  data.citizen = { displayName: 'Rosa Diaz' }
})

describe('writing down a call', () => {
  it('asks only what is needed, and opens the incident', async () => {
    data.live = live(TOWN, {})
    const { user, router } = open('/incidents')
    await user.click(await button('Write down a call'))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByRole('button', { name: 'Save and open it' })).toBeDisabled()
    await user.selectOptions(dialog.getByLabelText('What happened?'), 'flood')
    await user.selectOptions(dialog.getByLabelText('How bad is it?'), 'high')
    await user.click(dialog.getByLabelText('People are trapped'))
    await user.type(dialog.getByLabelText(/How many people/), '4')
    await user.type(dialog.getByLabelText('What did they say?'), 'Water is at the roof')
    expect(dialog.getByText(/Say where/)).toBeVisible()
    await user.type(dialog.getByLabelText('What is near them?'), 'Shell station')
    await user.type(dialog.getByLabelText('Their number'), '0917 123 4567')
    await user.click(dialog.getByRole('button', { name: 'Save and open it' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/incidents/i1')
    })
    expect(sent('logCall')).toEqual([
      expect.objectContaining({
        municipalityId: 'daet',
        reportType: 'flood',
        severity: 'high',
        trapped: true,
        hurt: false,
        people: 4,
        landmark: 'Shell station',
        callerPhone: '+639171234567',
      }),
    ])
    // Nobody showed the place on the map, so the server tells the team to ask.
    expect(sent('logCall')[0]).not.toHaveProperty('location')
  })

  const writeDown = async () => {
    data.live = live(TOWN, {})
    const { user, router } = open('/incidents')
    await user.click(await button('Write down a call'))
    await user.type(screen.getByLabelText('What is near them?'), 'Shell station')
    return { user, router }
  }

  it('is never lost by a slip: not by Escape, and not by a click beside it', async () => {
    const { user } = await writeDown()
    await user.click(screen.getByRole('dialog').parentElement ?? document.body)
    expect(screen.getByLabelText('What is near them?')).toHaveValue('Shell station')
    await user.keyboard('{Escape}')
    await user.click(await button('Keep writing'))
    expect(screen.getByLabelText('What is near them?')).toHaveValue('Shell station')
    await user.click(await button('Go back'))
    await user.click(await button('Throw it away'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('can be saved again after the line dropped, and is written down once', async () => {
    const { user, router } = await writeDown()
    await user.selectOptions(screen.getByLabelText('What happened?'), 'flood')
    await user.selectOptions(screen.getByLabelText('How bad is it?'), 'high')
    await user.type(screen.getByLabelText('What did they say?'), 'Water')
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 500 })
    call.mockRejectedValue(Object.assign(new Error('x'), { code: 'functions/unavailable' }))
    await user.click(await button('Save and open it'))
    expect(await screen.findByText(/It will not be written down twice/)).toBeVisible()
    call.mockResolvedValue({ reportId: 'i1' })
    await user.click(await button('Save and open it'))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/incidents/i1')
    })
    const keys = sent('logCall').map((one) => (one as { idempotencyKey: string }).idempotencyKey)
    expect(keys[0]).toEqual(expect.any(String))
    expect(new Set(keys).size).toBe(1)
  })

  it('becomes one incident when the words changed after the answer was lost', async () => {
    const { user, router } = await writeDown()
    await user.selectOptions(screen.getByLabelText('What happened?'), 'flood')
    await user.selectOptions(screen.getByLabelText('How bad is it?'), 'high')
    await user.type(screen.getByLabelText('What did they say?'), 'On the roof')
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 500 })
    call.mockRejectedValue(Object.assign(new Error('x'), { code: 'functions/unavailable' }))
    await user.click(await button('Save and open it'))
    expect(await screen.findByText(/It will not be written down twice/)).toBeVisible()
    vi.useRealTimers()
    call.mockImplementation((name, payload) =>
      Promise.resolve(
        name === 'logCall'
          ? { reportId: (payload as { description: string }).description }
          : { success: true },
      ),
    )
    await user.type(screen.getByLabelText('What did they say?'), ' with a baby')
    await user.click(await button('Save and open it'))
    await waitFor(() => {
      expect(sent('mergeDuplicates')).toEqual([
        expect.objectContaining({
          primaryReportId: 'On the roof with a baby',
          duplicateReportIds: ['On the roof'],
        }),
      ])
    })
    await waitFor(() => {
      expect(decodeURI(router.state.location.pathname)).toBe('/incidents/On the roof with a baby')
    })
  })

  it('is still there after the phone threw the page away', async () => {
    data.live = live(TOWN, {})
    const kept = { said: 'Water to the knee', landmark: 'School' }
    sessionStorage.setItem('call:a', JSON.stringify(kept))
    const { user } = open('/incidents')
    await user.click(await button('Write down a call'))
    expect(screen.getByLabelText('What did they say?')).toHaveValue('Water to the knee')
    await user.click(await button('Go back'))
    await user.click(await button('Throw it away'))
    expect(sessionStorage.getItem('call:a')).toBeNull()
  })

  it('asks before the Back button takes what was written along', async () => {
    data.live = live(TOWN, {})
    const { user, router } = open('/responders')
    act(() => {
      void router.navigate('/incidents')
    })
    await user.click(await button('Write down a call'))
    await user.type(screen.getByLabelText('What did they say?'), 'Water')
    act(() => {
      void router.navigate(-1)
    })
    await user.click(await button('Keep writing'))
    expect(screen.getByLabelText('What did they say?')).toHaveValue('Water')
    expect(router.state.location.pathname).toBe('/incidents')
    act(() => {
      void router.navigate(-1)
    })
    await user.click(await button('Throw it away'))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/responders')
    })
  })

  it('sends the place once somebody showed it on the map', async () => {
    data.live = live(PROVINCE, {})
    const { user } = open('/incidents')
    await user.click(await button('Write down a call'))
    const dialog = within(await screen.findByRole('dialog'))
    await user.selectOptions(dialog.getByLabelText('What happened?'), 'fire')
    await user.selectOptions(dialog.getByLabelText('How bad is it?'), 'low')
    await user.type(dialog.getByLabelText('What did they say?'), 'Smoke')
    expect(dialog.getByText('Choose the town.')).toBeVisible()
    await user.selectOptions(dialog.getByLabelText('Town'), 'labo')
    await user.click(dialog.getByLabelText('I can show the place on the map'))
    expect(dialog.getByRole('button', { name: 'Save and open it' })).toBeDisabled()
    await user.click(dialog.getByRole('button', { name: 'Drag the map' }))
    await user.click(dialog.getByRole('button', { name: 'Save and open it' }))
    await waitFor(() => {
      expect(sent('logCall')).toEqual([
        expect.objectContaining({
          municipalityId: 'labo',
          location: { lat: 14.12, lng: 122.96 },
        }),
      ])
    })
  })

  it('is not for an agency', async () => {
    data.live = live(AGENCY, {})
    open('/incidents')
    await screen.findByText('No town needs you right now.')
    expect(screen.queryByRole('button', { name: 'Write down a call' })).toBeNull()
  })
})

it('corrects what an incident is', async () => {
  data.live = live(TOWN, { incidents: [incident({ type: 'flood' })] })
  const { user } = open('/incidents/i1')
  await user.click(await button('Correct what it is'))
  const dialog = within(await screen.findByRole('dialog'))
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  await user.selectOptions(dialog.getByLabelText('What happened?'), 'landslide')
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => {
    expect(sent('correctIncident')).toEqual([
      expect.objectContaining({ reportId: 'i1', reportType: 'landslide', severity: 'medium' }),
    ])
  })
})

it('corrects who is in danger, and sends that only when it was changed', async () => {
  const lifeSafety = { trapped: false, injured: true }
  data.live = live(TOWN, { incidents: [incident({ type: 'flood', lifeSafety })] })
  const { user } = open('/incidents/i1')
  await user.click(await button('Correct what it is'))
  const dialog = within(await screen.findByRole('dialog'))
  expect(dialog.getByLabelText('People are hurt')).toBeChecked()
  await user.click(dialog.getByLabelText('People are trapped'))
  await user.type(dialog.getByLabelText(/How many people/), 'two')
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  await user.clear(dialog.getByLabelText(/How many people/))
  await user.type(dialog.getByLabelText(/How many people/), '2')
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => {
    expect(sent('correctIncident')).toEqual([
      expect.objectContaining({ people: { trapped: true, count: 2 } }),
    ])
  })
})

it.each([
  ['They need more help', 'What do they need?', 'Ambulance', 'needs_help'],
  ['They cannot finish it', 'Why not?', 'The road is blocked', 'cannot'],
])('writes down by radio: %s', async (label, ask, reason, to) => {
  data.live = live(TOWN, {
    incidents: [incident({ status: 'en_route' })],
    teams: [team({ status: 'en_route' })],
  })
  const { user } = open('/incidents/i1')
  await user.click(await button('They told us by radio'))
  const dialog = within(await screen.findByRole('dialog'))
  await user.click(dialog.getByLabelText(label))
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  await user.selectOptions(dialog.getByLabelText(ask), reason)
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => {
    expect(sent('updateTeam')).toEqual([expect.objectContaining({ dispatchId: 'd1', to, reason })])
  })
})

it('writes down what a team says on the radio, and asks how it ended', async () => {
  data.live = live(TOWN, {
    incidents: [incident({ status: 'en_route' })],
    teams: [team({ status: 'en_route' })],
  })
  const { user } = open('/incidents/i1')
  await user.click(await button('They told us by radio'))
  const dialog = within(await screen.findByRole('dialog'))
  // Never back to a step that they have passed.
  expect(dialog.queryByLabelText('They are on the way')).toBeNull()
  expect(dialog.queryByLabelText('They cannot go')).toBeNull()
  await user.click(dialog.getByLabelText('They are finished'))
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  await user.type(dialog.getByLabelText('How did it end?'), 'Everyone is out.')
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => {
    expect(sent('updateTeam')).toEqual([
      expect.objectContaining({ dispatchId: 'd1', to: 'resolved', summary: 'Everyone is out.' }),
    ])
  })
})

const warning = (towns: string[], change: object = {}) => ({
  ...{ hazardType: 'flood', message: 'Go up.', affectedMunicipalityIds: towns },
  ...{ publishedAt: Date.now(), visibility: 'public', ...change },
})

describe('ending a warning', () => {
  it('tells people that it is over', async () => {
    data.live = live(TOWN, {})
    data.lists = { alerts: [['a1', warning(['daet'])]] }
    const { user } = open('/public')
    await user.click(await button('It is over: Go up.'))
    const dialog = within(await screen.findByRole('dialog'))
    await user.type(dialog.getByLabelText('What must people know now?'), 'You can go home.')
    await user.click(dialog.getByRole('button', { name: 'Tell people it is over' }))
    await waitFor(() => {
      expect(sent('endAlert')).toEqual([{ alertId: 'a1', message: 'You can go home.' }])
    })
  })

  it('warns before people are sent home while an order to leave is still on', async () => {
    data.live = live(TOWN, {})
    const order = { hazardType: 'evacuation_order', message: 'Leave.' }
    data.lists = {
      alerts: [
        ['a1', warning(['daet'])],
        ['a2', warning(['daet', 'labo'], order)],
      ],
    }
    const { user } = open('/public')
    await user.click(await button('It is over: Go up.'))
    expect(await screen.findByRole('note')).toHaveTextContent(
      /^Do not send people home yet\..*still on in Daet\./,
    )
  })

  it('changes a warning without telling anybody that it is over', async () => {
    data.live = live(TOWN, {})
    data.lists = {
      alerts: [
        [
          'a1',
          warning(['daet'], { affectedBarangayIds: ['Lag-on'], publishedAt: 7, updatedAt: 9 }),
        ],
      ],
    }
    const { user } = open('/public')
    expect(await screen.findByText('Flood warning: only Lag-on')).toBeVisible()
    await user.click(await button('Change: Go up.'))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('Nothing has changed yet.')).toBeVisible()
    await user.type(dialog.getByLabelText('Message'), ' Now.')
    await user.click(dialog.getByText('Only in Lag-on'))
    await user.click(dialog.getByRole('checkbox', { name: 'Bagasbas' }))
    // Another barangay has to hear it, so this is no choice.
    expect(dialog.getByText(/People will be told again/)).toBeVisible()
    expect(dialog.queryByRole('checkbox', { name: 'Tell people again' })).toBeNull()
    await user.click(dialog.getByRole('button', { name: 'Next: read it once more' }))
    const read = within(await screen.findByRole('dialog', { name: 'Read it once more' }))
    expect(read.getByText('Flood warning: only Lag-on, Bagasbas')).toBeVisible()
    await user.click(read.getByRole('button', { name: 'Change it and tell people' }))
    await waitFor(() => {
      expect(sent('changeAlert')).toEqual([
        {
          ...{ alertId: 'a1', message: 'Go up. Now.', barangays: ['Lag-on', 'Bagasbas'] },
          ...{ startsAt: null, endsAt: null, tellAgain: true, seenAt: 9 },
          idempotencyKey: expect.any(String) as string,
        },
      ])
    })
  })

  it('never writes over what the other desk just added', async () => {
    data.live = live(TOWN, {})
    const stored = (change: object) => ({
      alerts: [['a1', warning(['daet'], { publishedAt: 7, ...change })] as [string, object]],
    })
    data.lists = stored({ affectedBarangayIds: ['Lag-on'] })
    const { user, router } = open('/public')
    await user.click(await button('Change: Go up.'))
    data.lists = stored({
      ...{ affectedBarangayIds: ['Lag-on', 'Camambugan'], message: 'Leave now.', updatedAt: 9 },
    })
    // The page hears of it.
    await act(() => router.navigate('/public?again'))
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Somebody else just changed it' }),
    )
    expect(dialog.getByText('Flood warning: only Lag-on, Camambugan')).toBeVisible()
    await user.click(dialog.getByRole('button', { name: 'Change this one' }))
    expect(await screen.findByLabelText('Message')).toHaveValue('Leave now.')
    expect(sent('changeAlert')).toEqual([])
  })

  it('asks when it starts, and refuses an end before that', async () => {
    data.live = live(TOWN, {})
    const [from, until] = [Date.now() + 48 * 60 * MIN, Date.now() + 60 * 60 * MIN]
    const classes = { hazardType: 'class_suspension', effectiveFrom: from, effectiveUntil: until }
    data.lists = { alerts: [['a1', warning(['daet'], classes)]] }
    const { user } = open('/public')
    await user.click(await button('Change: Go up.'))
    const ends = await screen.findByLabelText('Ends')
    expect(screen.getByLabelText('Starts')).toBeVisible()
    fireEvent.change(ends, { target: { value: toTimeField(from - 60 * MIN) } })
    expect(screen.getByText('It must end after it starts.')).toBeVisible()
  })

  it('leaves the warning of several towns to the province, and an ended one alone', async () => {
    data.live = live(TOWN, {})
    data.lists = {
      alerts: [
        ['a1', warning(['daet', 'labo'])],
        ['a2', warning(['daet'], { endedAt: 5, effectiveUntil: 5 })],
      ],
    }
    open('/public')
    expect(await screen.findByText('It is over')).toBeVisible()
    expect(screen.queryByRole('button', { name: /^It is over/ })).toBeNull()
  })
})

describe('a citizen who asked to be deleted', () => {
  const asked = (change: object = {}) => {
    data.live = live(PROVINCE, {})
    data.lists = {
      deletions: [
        ['e1', { citizenUid: 'c1', status: 'pending_review', requestedAt: 1, ...change }],
      ],
    }
  }

  it('is answered by the province', async () => {
    asked()
    const { user } = open('/offices')
    await user.click(await button('Answer Rosa Diaz'))
    await user.click(await button('Delete it all'))
    await waitFor(() => {
      expect(sent('approveErasureRequest')).toEqual([{ erasureRequestId: 'e1', approved: true }])
    })
  })

  it('is told apart from others by a code when they gave no name', async () => {
    asked({ citizenUid: 'xyz-4f8k2p' })
    data.citizen = {}
    const { user } = open('/offices')
    expect(await screen.findByText('Account 4F8K2P')).toBeVisible()
    await user.click(await button('Answer citizen 4F8K2P'))
    expect(await screen.findByText('Delete everything about citizen 4F8K2P?')).toBeVisible()
  })

  it('cannot be deleted while a case needs the records', async () => {
    asked({ legalHold: true, legalHoldReason: 'Court order' })
    open('/offices')
    expect(await screen.findByText(/Court order/)).toBeVisible()
    expect(screen.queryByRole('button', { name: /Answer/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'The case is over' })).toBeVisible()
  })
})

it('says who wrote down what a team told by radio', () => {
  const line = { at: 1, what: 'on_scene', team: 'Carlo Nieva' }
  const words = (who?: string) => historyWords({ ...line, ...(who && { who }) }, () => '')
  expect(words('Dina Cruz')).toBe('Carlo Nieva reached the scene (written down by Dina Cruz)')
  expect(words('Carlo Nieva')).toBe('Carlo Nieva reached the scene')
  expect(words()).toBe('Carlo Nieva reached the scene')
})

describe('everybody who waits', () => {
  const three = ['i1', 'i2', 'i3'].map((id) => incident({ id, barangay: 'Lag-on' }))
  const groups = [
    { types: ['flood'], people: 3 },
    { types: ['fire'], people: 1 },
  ]
  const counted = { people: 4, groups, called: ['i2'], silent: 0, missed: 0 }

  it('gets one message, and the office sees first how many they are', async () => {
    data.live = live(TOWN, { incidents: [...three, incident({ id: 'i4', barangay: '' })] })
    call.mockResolvedValue(counted)
    const { user } = open('/incidents')
    await user.click(await button('Write to all waiting'))
    expect(await screen.findByText('4 people get it: Fire 1, Flood 3.')).toBeVisible()
    expect(screen.getByText(/^1 person called and cannot read it/)).toBeVisible()
    expect(
      within(screen.getByRole('dialog')).getByRole('link', { name: /Lag-on/ }),
    ).toHaveAttribute('href', '/incidents/i2')
    expect(await button('Send to 4 people')).toBeDisabled()
    await user.selectOptions(screen.getByLabelText('Where'), 'Lag-on (3 incidents)')
    expect(screen.getByText(/1 incident do(es)? not say the barangay/)).toBeVisible()
    await user.click(screen.getByLabelText(/Call 911 at once/))

    call.mockResolvedValue({ ...counted, missed: 2 })
    await user.click(await button('Send to 4 people'))
    expect(await screen.findByText(/2 people did not get it. Press Send again/)).toBeVisible()
    call.mockResolvedValue({ ...counted, silent: 1 })
    await user.click(await button('Send to 4 people'))
    expect(await screen.findByText(/Sent to 4 people. 1 phone did not ring/)).toBeVisible()
    const [first, second] = sent('writeToWaiting').filter(
      (one) => (one as { say: unknown }).say !== null,
    )
    expect(first).toMatchObject({ townId: 'daet', barangay: 'Lag-on', say: { ready: 'worse' } })
    // The same key, so nobody gets it twice.
    expect(second).toEqual(first)
  })

  it('says whom dangerous words leave out, and does not count them', async () => {
    data.live = live(TOWN, { incidents: three })
    call.mockResolvedValue(counted)
    const { user } = open('/incidents')
    await user.click(await button('Write to all waiting'))
    await user.click(screen.getByLabelText(/go to a higher place now/))
    expect(await screen.findByText('3 people get it: Flood 3.')).toBeVisible()
    expect(screen.getByText(/^1 person does not get it: Fire 1/)).toBeVisible()
    expect(await button('Send to 3 people')).toBeEnabled()
    await user.click(screen.getByLabelText(/Stay inside/))
    expect(screen.getByText('Nobody here gets it.')).toBeVisible()
    expect(await button('Send to 0 people')).toBeDisabled()
  })

  const said = (is: AskedPerson['is']) => ({
    askedAll: {
      ...{ yes: 0, no: 0, unknown: 0, wrote: 0, waiting: 0, called: 0, not_asked: 0, [is]: 1 },
      askedAt: Date.now() - 5 * 60_000,
      ...(is !== 'waiting' && { answeredAt: Date.now() - 5 * 60_000 }),
      ...{ isNoByPhone: false, people: [{ id: 'i1', is, at: Date.now() - 5 * 60_000 }] },
    },
  })

  it('is asked who still needs help, and one press shows only who does, or who is silent', async () => {
    const [first, second, third] = three
    const answered = [
      { ...first, status: 'verified', ...said('no') },
      { ...second, ...said('yes') },
      { ...third, ...said('waiting') },
    ] as typeof three
    data.live = live(TOWN, { incidents: answered })
    call.mockResolvedValue(counted)
    const { user } = open('/incidents')
    await user.click(await button('Need no help: 1'))
    expect(screen.getByText('They say no help is needed, 5 min ago')).toBeVisible()
    expect(screen.getByText('Showing 1 of 3 incidents.')).toBeVisible()
    await user.click(await button('Still need help: 1'))
    expect(screen.getByText('They still need help, 5 min ago')).toBeVisible()
    await user.click(await button('No clear answer: 1'))
    expect(screen.getByText('No answer yet, asked 5 min ago')).toBeVisible()
    await user.click(await button('Show all'))
    expect(screen.queryByText(/^Showing/)).toBeNull()

    await user.click(await button('Write to all waiting'))
    await user.click(screen.getByLabelText('Do you still need help there?'))
    expect(screen.getByText(/They answer with one press/)).toBeVisible()
    await user.click(await button('Send to 4 people'))
    expect(sent('writeToWaiting').at(-1)).toMatchObject({ say: { ready: 'needed' } })
  })

  it('keeps what they say when the office calls, and that nobody picked up', async () => {
    const lifeSafety = { trapped: false, injured: true }
    data.live = live(TOWN, {
      incidents: [incident({ status: 'verified', lifeSafety, ...said('waiting') })],
    })
    call.mockResolvedValue({ reportId: 'i1' })
    const { user } = open('/incidents/i1')
    await user.click(await button('Call and write it down'))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('Ask first about the people who were hurt.')).toBeVisible()
    await user.click(dialog.getByRole('button', { name: 'Nobody picked up' }))
    expect(sent('theySaid')).toMatchObject([{ reportId: 'i1', said: 'no_pick_up' }])
    // It stays open, so that a slip can be put right.
    expect(dialog.getByRole('button', { name: 'Done' })).toBeVisible()
  })

  it('writes down a call before anybody was written to', async () => {
    data.live = live(TOWN, { incidents: [incident({ status: 'verified' })] })
    call.mockResolvedValue({ reportId: 'i1' })
    const { user } = open('/incidents/i1')
    await user.click(await button('Write down what they said'))
    await user.click(await button('They need no help'))
    expect(sent('theySaid')).toMatchObject([{ reportId: 'i1', said: 'no' }])
  })

  it('takes back what was written down by mistake', async () => {
    const { askedAll } = said('no')
    const people = askedAll.people.map((one) => ({
      ...one,
      ...{ byPhone: true as const, canUndo: true as const },
    }))
    data.live = live(TOWN, {
      incidents: [incident({ status: 'verified', askedAll: { ...askedAll, people } })],
    })
    call.mockResolvedValue({ reportId: 'i1' })
    const { user } = open('/incidents/i1')
    await user.click(await button('Call and write it down'))
    await user.click(await button('Undo'))
    expect(sent('theySaid').at(-1)).toMatchObject({ reportId: 'i1', said: 'undo' })
  })

  it('has no quick way to close an incident where people were hurt', async () => {
    const lifeSafety = { trapped: false, injured: true }
    const hurt = incident({ status: 'verified', lifeSafety, ...said('no') })
    data.live = live(TOWN, { incidents: [hurt] })
    open('/incidents/i1')
    expect(await screen.findAllByText(/But people were hurt, so call them/)).not.toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Close it' })).toBeNull()
  })

  it('can be closed from its page when they say that it is over', async () => {
    const over = said('no')
    data.live = live(TOWN, { incidents: [incident({ status: 'verified', ...over })] })
    const { user } = open('/incidents/i1')
    await user.click(await button('Close it'))
    expect(await screen.findByRole('dialog')).toBeVisible()
  })

  it('is confirmed and closed in one go when nobody had checked it yet', async () => {
    const over = said('no')
    data.live = live(TOWN, { incidents: [incident({ status: 'new', ...over })] })
    call.mockResolvedValue({ status: 'verified' })
    const { user } = open('/incidents/i1')
    await user.click(await button('It was real. Close it'))
    const asks = within(await screen.findByRole('dialog'))
    expect(asks.getByText('This also says that the report was real.')).toBeVisible()
    await user.click(asks.getByRole('button', { name: 'Close incident' }))
    await waitFor(() => {
      expect(sent('closeReport')).toEqual([
        expect.objectContaining({
          reportId: 'i1',
          closureSummary: 'The people there say they need no help.',
        }),
      ])
    })
    expect(sent('verifyReport')).toHaveLength(1)
  })

  it('is no button while there are only a few, or somebody is on the way', async () => {
    data.live = live(TOWN, { incidents: three, teams: [team({ incidentId: 'i1' })] })
    open('/incidents')
    await button('Write down a call')
    expect(screen.queryByRole('button', { name: 'Write to all waiting' })).toBeNull()
  })
})

describe('a town that asks the province for help', () => {
  const ask = { need: 'boat' as const, at: Date.now() - 2 * 60_000 }

  it('chooses what it needs, and sees that it waits', async () => {
    data.live = live(TOWN, { incidents: [incident({ status: 'verified' })] })
    call.mockResolvedValue({ reportId: 'i1' })
    const { user } = open('/incidents/i1')
    await user.click(await button('Ask the province'))
    const dialog = within(await screen.findByRole('dialog'))
    await user.click(dialog.getByLabelText('A boat'))
    await user.click(dialog.getByRole('button', { name: 'Ask the province' }))
    expect(sent('askProvince')).toMatchObject([{ reportId: 'i1', need: 'boat' }])
  })

  it('is told when nothing will come', async () => {
    const boat = { ...ask, answer: 'cannot' as const, answeredAt: Date.now() }
    const people = { need: 'people' as const, at: ask.at + 1, answer: 'helps' as const }
    const provinceAsks = [boat, people]
    data.live = live(TOWN, { incidents: [incident({ status: 'verified', provinceAsks })] })
    call.mockResolvedValue({ reportId: 'i1' })
    const { user } = open('/incidents/i1')
    expect(await screen.findAllByText(/The province cannot send a boat/)).not.toHaveLength(0)
    // A "no" to one never hides the promise of the other.
    expect(screen.getByText('More people: the province is helping')).toBeVisible()
    await user.click(await button('Got it'))
    expect(sent('askProvince')).toMatchObject([{ reportId: 'i1', dropAskedAt: ask.at }])
  })

  it('can be the first thing to do about a report that is real', async () => {
    data.live = live(TOWN, { incidents: [incident({ status: 'new' })] })
    call.mockResolvedValue({ reportId: 'i1', status: 'verified' })
    const { user } = open('/incidents/i1')
    await user.click(await button('It is real. Ask the province'))
    const dialog = within(await screen.findByRole('dialog'))
    await user.click(dialog.getByLabelText('More people'))
    await user.click(dialog.getByRole('button', { name: 'It is real. Ask the province' }))
    await waitFor(() => {
      expect(sent('askProvince')).toMatchObject([{ reportId: 'i1', need: 'people' }])
    })
    expect(sent('verifyReport')).toHaveLength(1)
  })

  it('makes the province stop what the town needs no more', async () => {
    const boat = { ...ask, answer: 'helps' as const, answeredAt: 1, withdrawnAt: Date.now() }
    const one = incident({ status: 'verified', provinceAsks: [boat], isAskedOfUs: true })
    data.live = live(PROVINCE, { incidents: [one] })
    call.mockResolvedValue({ reportId: 'i1' })
    const { user } = open('/incidents/i1')
    expect(await screen.findByText('Daet does not need a boat any more')).toBeVisible()
    await user.click(await button('They were told to stop'))
    expect(sent('answerTown')).toMatchObject([{ answer: 'seen', askedAt: ask.at }])
  })

  it('is answered by the province, which hears about it at once', async () => {
    const one = incident({ status: 'verified', provinceAsks: [ask], isAskedOfUs: true })
    data.live = live(PROVINCE, { incidents: [one] })
    call.mockResolvedValue({ reportId: 'i1' })
    const { user } = open('/incidents/i1')
    expect(await screen.findAllByText(/asks for a boat/)).not.toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Ask the province' })).toBeNull()
    await user.click(await button('We are helping'))
    expect(sent('answerTown')).toMatchObject([{ reportId: 'i1', answer: 'helps', askedAt: ask.at }])
  })
})

describe('somebody who calls about what they reported', () => {
  const report = (more: object = {}) => ({
    ...{ reportType: 'flood', severity: 'high', status: 'new', barangayId: 'Bagasbas' },
    ...{ municipalityId: 'daet', municipalityLabel: 'Daet', submittedAt: Date.now() - 12 * 60_000 },
    ...more,
  })
  const NUMBER = '+639171234567'

  it('is found by their number, open ones first and joined ones where they live on', async () => {
    data.live = live(TOWN, {})
    data.reportsOf = {
      [NUMBER]: {
        old: report({ reportType: 'fire', status: 'closed' }),
        joined: report({ status: 'merged_as_duplicate', mergedInto: 'kept' }),
        kept: report({ barangayId: 'Lag-on', status: 'verified' }),
      },
    }
    const { user, router } = open('/incidents')
    await user.click(await button(/Find/))
    await user.type(await screen.findByRole('combobox'), '0917 123 4567')
    const found = await screen.findAllByRole('option', { name: /This number/ })
    expect(found.map((one) => one.textContent)).toEqual([
      expect.stringMatching(/Flood, Lag-on, Daet.*Open · reported 12 min ago/),
      expect.stringMatching(/Fire, Bagasbas, Daet.*Closed/),
    ])
    await user.keyboard('{Enter}')
    expect(router.state.location.pathname).toBe('/incidents/kept')
  })

  it('is never told that they did not report: it can be in another town', async () => {
    data.live = live(TOWN, {})
    const { user } = open('/incidents')
    await user.click(await button(/Find/))
    await user.type(await screen.findByRole('combobox'), '0917 999 9999')
    expect(
      await screen.findByText(
        'Nobody in Daet reported with this number. It can be in another town: ask the province.',
      ),
    ).toBeVisible()
    await user.type(screen.getByRole('combobox'), '{Backspace}')
    expect(await screen.findByText('Write the whole number.')).toBeVisible()
  })

  it('is not looked for by an agency, which may not know whose number it is', async () => {
    data.live = live(AGENCY, {})
    data.reportsOf = { [NUMBER]: { r9: report() } }
    const { user } = open('/')
    await user.click(await button(/Find/))
    await user.type(await screen.findByRole('combobox'), '0917 123 4567')
    expect(await screen.findByText(/Nothing found/)).toBeVisible()
    expect(screen.queryByText('This number')).toBeNull()
  })

  it('is not written down twice: the form shows what the number reported', async () => {
    data.live = live(TOWN, {})
    data.reportsOf = { [NUMBER]: { r9: report() } }
    const { user, router } = open('/incidents')
    await user.click(await button('Write down a call'))
    await user.type(screen.getByLabelText('Their number'), '09171234567')
    expect(await screen.findByText(/This number has reported before/)).toBeVisible()
    await user.click(await button('Open it'))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/incidents/r9')
    })
    expect(screen.queryByText('Throw this call away?')).toBeNull()
  })

  it('loses no word of the call when the other incident is opened', async () => {
    data.live = live(TOWN, {})
    data.reportsOf = { [NUMBER]: { r9: report() } }
    const { user, router } = open('/incidents')
    await user.click(await button('Write down a call'))
    await user.type(screen.getByLabelText('What did they say?'), 'The roof is gone')
    await user.type(screen.getByLabelText('Their number'), '09171234567')
    await user.click(await button('Open it'))
    expect(await screen.findByText('Throw this call away?')).toBeVisible()
    expect(router.state.location.pathname).toBe('/incidents')
  })

  it('is never taken for somebody new when the number could not be checked', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    data.live = live(TOWN, {})
    data.isOffline = true
    const { user } = open('/incidents')
    await user.click(await button('Write down a call'))
    await user.type(screen.getByLabelText('Their number'), '09171234567')
    expect(await screen.findByText(/We could not check if this number/)).toBeVisible()
  })

  it('shows all that they reported, not only the first three', async () => {
    data.live = live(TOWN, {})
    data.reportsOf = { [NUMBER]: { r1: report(), r2: report(), r3: report(), r4: report() } }
    const { user } = open('/incidents')
    await user.click(await button('Write down a call'))
    await user.type(screen.getByLabelText('Their number'), '09171234567')
    expect(await screen.findAllByRole('button', { name: 'Open it' })).toHaveLength(3)
    await user.click(await button('And 1 more. Show all'))
    expect(screen.getAllByRole('button', { name: 'Open it' })).toHaveLength(4)
  })

  it('has a number that was taken out by mistake put back', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    data.caller = { value: null, before: ['+639987654321', NUMBER] }
    const { user } = open('/incidents/i1')
    // The newest one can be the wrong one, so the one before it is there too.
    expect(await button('Put 0998 765 4321 back, just taken out')).toBeVisible()
    await user.click(await button('Put 0917 123 4567 back'))
    await waitFor(() => {
      expect(sent('setCallerNumber')).toEqual([expect.objectContaining({ phone: NUMBER })])
    })
  })

  it('can be the landline of a house, said without the area code', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    const { user } = open('/incidents/i1')
    await user.click(await button('Wrong number?'))
    await user.type(screen.getByLabelText('Their number'), '721-1216')
    await user.click(await button('Save'))
    await waitFor(() => {
      expect(sent('setCallerNumber')).toEqual([expect.objectContaining({ phone: '+63547211216' })])
    })
  })

  it('gets the right number when one digit was wrong', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    const { user } = open('/incidents/i1')
    await user.click(await button('Wrong number?'))
    await user.type(screen.getByLabelText('Their number'), '0917 123 4567')
    expect(screen.getByText('That is the number we have.')).toBeVisible()
    await user.type(screen.getByLabelText('Their number'), '{Backspace}8')
    await user.click(await button('Save'))
    await waitFor(() => {
      expect(sent('setCallerNumber')).toEqual([
        expect.objectContaining({ reportId: 'i1', phone: '+639171234568' }),
      ])
    })
  })
})

describe('the citizen who reported', () => {
  const MINUTE = 60_000
  const wrote = (words: string, more: object = {}) => ({
    ...{ id: words, from: 'citizen', words, at: Date.now() - MINUTE, kind: 'words' },
    ...more,
  })
  const knows = (known: object) => {
    data.lists['talk:i1'] = [['i1', known]]
  }

  it('is asked with one press', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    knows({})
    const { user } = open('/incidents/i1')
    await user.click(await button('Call does not get through? Write'))
    await user.click(await button('Is anybody hurt?'))
    await waitFor(() => {
      expect(sent('writeToCitizen')).toEqual([
        expect.objectContaining({ reportId: 'i1', say: { ready: 'hurt' } }),
      ])
    })
    await button('Call does not get through? Write')
  })

  it('stands at the top until somebody has read what they wrote', async () => {
    const citizen = { since: Date.now() - MINUTE, from: ['i1'] }
    data.live = live(TOWN, { incidents: [incident({ status: 'assigned', citizen })] })
    const words = wrote('The water is rising')
    knows({ talk: [words] })
    const { user } = open('/incidents/i1')
    const box = within(await screen.findByRole('region', { name: 'Messages with the citizen' }))
    expect(box.getByText('The water is rising')).toBeVisible()
    const list = within(screen.getByRole('region', { name: /Act now/ }))
    expect(list.getByText(/The citizen wrote to you/)).toBeVisible()
    expect(list.getByText('“The water is rising”')).toBeVisible()
    // Calling comes first. Writing is for when they do not pick up.
    const [first] = [...box.getAllByRole('link'), ...box.getAllByRole('button')]
    expect(first).toHaveAttribute('href', 'tel:+639171234567')
    await user.click(box.getByRole('button', { name: 'We read it' }))
    await waitFor(() => {
      expect(sent('writeToCitizen')).toEqual([
        expect.objectContaining({ say: null, readUpTo: words.at }),
      ])
    })
  })

  it('is not said to have heard it when their phone did not ring', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    const told = { id: 't', from: 'office', words: 'Leave the house now.', kind: 'tell' }
    knows({ talk: [{ ...told, at: Date.now(), noRing: true, office: 'Daet MDRRMO' }] })
    call.mockResolvedValue({ hasRung: false })
    const { user } = open('/incidents/i1')
    const box = within(await screen.findByRole('region', { name: 'Messages with the citizen' }))
    expect(box.getByText(/Daet MDRRMO wrote/)).toBeVisible()
    expect(box.getByText(/Their phone did not ring/)).toBeVisible()
    await user.click(box.getByRole('button', { name: 'Write to them' }))
    await user.click(box.getByRole('button', { name: 'Is anybody hurt?' }))
    expect(await screen.findByText(/Written down, but their phone did not ring/)).toBeVisible()
  })

  it('gets one message when it is sent again after an error, and a draft waits', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    knows({})
    const first = open('/incidents/i1')
    await first.user.click(await button('Call does not get through? Write'))
    await first.user.type(await screen.findByLabelText(/Or write it yourself/), 'Stay there')
    cleanup()

    const { user } = open('/incidents/i1')
    expect(await screen.findByLabelText(/Or write it yourself/)).toHaveValue('Stay there')
    call.mockRejectedValueOnce({ code: 'functions/failed-precondition' })
    await user.click(await button('Send to the citizen'))
    await waitFor(() => {
      expect(sent('writeToCitizen')).toHaveLength(1)
    })
    await user.click(await button('Send to the citizen'))
    await button('Call does not get through? Write')
    const keys = sent('writeToCitizen').map(
      (one) => (one as { idempotencyKey: string }).idempotencyKey,
    )
    expect(keys).toHaveLength(2)
    expect(new Set(keys).size).toBe(1)
  })

  it('is heard before the incident is closed over their words', async () => {
    const citizen = { since: Date.now() - MINUTE, from: ['i1'] }
    data.live = live(TOWN, { incidents: [incident({ status: 'resolved', citizen })] })
    knows({ talk: [wrote('There is a live wire in the water')] })
    const { user } = open('/incidents/i1')
    await user.click(await button(/^Close/))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('“There is a live wire in the water”')).toBeVisible()
  })

  it('never hides the worst words behind the newest', async () => {
    const citizen = { since: Date.now() - MINUTE, from: ['i1'] }
    data.live = live(TOWN, { incidents: [incident({ citizen })] })
    knows({ talk: [wrote('My child fell in the water'), wrote('Hello? Please hurry')] })
    const { user } = open('/incidents/i1')
    const list = within(await screen.findByRole('region', { name: /Act now/ }))
    expect(list.getByText('“My child fell in the water”')).toBeVisible()
    await user.click(await button(/^Not real/))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('“My child fell in the water”')).toBeVisible()
    expect(dialog.getByText('“Hello? Please hurry”')).toBeVisible()
  })

  const notSafe = () => {
    const at = Date.now() - 3 * MINUTE
    const citizen = { since: Date.now() - MINUTE, from: ['i1'] }
    data.live = live(TOWN, { incidents: [incident({ citizen })] })
    const ask = { ...{ from: 'office', kind: 'yes_no', at }, words: 'Are you safe where you are?' }
    knows({
      talk: [
        { ...ask, id: 'q1', ready: 'safe' },
        { ...ask, id: 'q2', ready: 'needed', toAll: true, at: at + 1000, words: 'Help there?' },
        wrote('No', { answers: 'q1' }),
        wrote('Please', { at: Date.now() - 1000 }),
      ],
    })
  }

  it('never shows a bare "No": it can mean that they are not safe', async () => {
    notSafe()
    open('/incidents/i1')
    const talk = within(await screen.findByRole('region', { name: 'Messages with the citizen' }))
    const said = 'They say that they are not safe'
    expect(talk.getByText('No').closest('li')).toHaveTextContent(
      `${said}.Are you safe where you are?No`,
    )
    expect(screen.getAllByText(new RegExp(said))).not.toHaveLength(1)
    expect(screen.queryByText('“No”')).toBeNull()
  })

  it('says danger first on the bar, also when they wrote again after it', async () => {
    notSafe()
    open('/responders')
    const link = await screen.findByRole('link', { name: 'Open' })
    expect(link.parentElement).toHaveTextContent(
      '1 more message with this:They say that they are not safe. Are you safe where you are? No',
    )
  })
  it('is on the bar of every page, also when something older is worse', async () => {
    const citizen = { since: Date.now() - MINUTE, from: ['i1'] }
    const older = { status: 'verified', severity: 'high', changedAt: Date.now() - 60 * MINUTE }
    data.live = live(TOWN, {
      incidents: [
        incident({ id: 'old', type: 'medical', ...older } as Parameters<typeof incident>[0]),
        incident({ citizen }),
      ],
    })
    knows({ talk: [wrote('First'), wrote('My father is under the roof')] })
    open('/responders')
    const bars = await screen.findAllByRole('status')
    const bar = bars.find((one) => one.textContent.includes('A citizen wrote.'))
    expect(bar).toHaveTextContent('1 more message before this:“My father is under the roof”')
    expect(within(bar!).getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/incidents/i1',
    )
  })

  it('tells where they are, and the words go to the team with one press', async () => {
    data.live = live(TOWN, { incidents: [incident({ doubt: 'caller' })] })
    knows({ talk: [wrote('Behind the blue church, second house'), wrote('Yes')] })
    const { user } = open('/incidents/i1')
    await user.click(await button(/Set the place/))
    const dialog = within(await screen.findByRole('dialog'))
    await user.click(dialog.getByRole('button', { name: /Use these words/ }))
    expect(dialog.getByLabelText('What is near them?')).toHaveValue(
      'Behind the blue church, second house',
    )
  })

  it('keeps every unread word in sight while who is in danger is written down', async () => {
    const citizen = { since: Date.now() - MINUTE, from: ['i1'] }
    data.live = live(TOWN, { incidents: [incident({ citizen })] })
    const words = ['Nalulunod!', 'Hello? please hurry', 'Where are you', 'We are on the roof']
    knows({ talk: [...words.map((one) => wrote(one)), wrote('Yes')] })
    const { user } = open('/incidents/i1')
    await user.click(await button(/Write down who is in danger/))
    const list = within(await screen.findByRole('list', { name: 'What the citizen wrote' }))
    expect(list.getAllByRole('listitem').map((one) => one.textContent)).toEqual(
      words.map((one) => `“${one}”`),
    )
  })

  it('counts what was read before, where it does not show it', async () => {
    data.live = live(TOWN, { incidents: [incident({ doubt: 'caller' })] })
    const talk = ['One', 'Two', 'Three', 'Four'].map((one) => wrote(one))
    knows({ talk, officeSeenAt: Date.now() })
    const { user } = open('/incidents/i1')
    await user.click(await button(/Set the place/))
    const list = within(await screen.findByRole('list', { name: 'What the citizen wrote' }))
    expect(list.getByText(/1 more message before this, which you have read/)).toBeVisible()
    expect(list.queryByText('“One”')).toBeNull()
  })

  it('is called about it, and then it stays closed without any typing', async () => {
    const citizen = { since: Date.now() - MINUTE, from: ['i1'], isNotSolved: true }
    data.live = live(TOWN, { incidents: [incident({ status: 'closed', citizen })] })
    knows({ talk: [wrote('No, not yet', { isSolved: false })] })
    const { user } = open('/incidents/i1')
    await user.click(await button('We called. It stays closed'))
    await waitFor(() => {
      expect(sent('writeToCitizen')).toEqual([expect.objectContaining({ say: 'called' })])
    })
  })

  it('can say that it is not solved after it was closed, and it is opened again', async () => {
    const citizen = { since: Date.now() - MINUTE, from: ['i1'], isNotSolved: true }
    const closed = incident({ status: 'closed', citizen })
    data.live = live(TOWN, { incidents: [closed] })
    knows({ talk: [wrote('No, not yet', { isSolved: false })] })
    const { user } = open('/incidents/i1')
    const box = within(await screen.findByRole('region', { name: 'Messages with the citizen' }))
    await user.click(box.getByRole('button', { name: 'Open it again' }))
    await waitFor(() => {
      expect(sent('writeToCitizen')).toHaveLength(1)
    })
    expect(sent('reopenReport')).toEqual([
      expect.objectContaining({ reason: 'The citizen says that it is not solved' }),
    ])
  })

  it('has to be called when they called, or when their phone did not ring', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    knows({ talk: [wrote('Is anybody hurt?', { from: 'office', kind: 'yes_no', noRing: true })] })
    open('/incidents/i1')
    expect(await screen.findByText(/Their phone did not ring/)).toBeVisible()
    knows({ takenBy: 'admin' })
    open('/incidents/i1')
    expect(await screen.findByText(/you cannot write to them/)).toBeVisible()
  })
})
