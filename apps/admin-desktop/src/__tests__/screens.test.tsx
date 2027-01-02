import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { loadHistory } from '../data/actions'
import type { Team } from '../lib/incidents'
import { AGENCY, incident, live, MIN, open, person, PROVINCE, request, team, TOWN } from './office'

const data = vi.hoisted<{
  live: unknown
  actions: Record<string, unknown>
  joined: unknown[]
  caller: { value?: string | null; before: string[]; refused?: boolean }
  photos: { value?: unknown[]; refused?: boolean }
}>(() => ({ live: {}, actions: {}, joined: [], caller: { before: [] }, photos: {} }))

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('../data/LiveData', () => ({
  useLive: () => data.live,
  within: () => [],
  DISPATCH_FIELDS: {},
}))
vi.mock('../data/useLiveQuery', () => ({
  useLiveQuery: () => ({ items: [], ready: true, failed: false }),
}))
vi.mock('../data/usePhonesThatRing', () => ({
  usePhonesReady: () => ({ value: { towns: { daet: 134, basud: 0 }, anywhere: 2 } }),
  usePhonesThatRing: () => 136,
}))
vi.mock('../data/useClosedRoads', () => ({ useClosedRoads: () => [] }))
vi.mock('../data/useTownInfo', () => ({
  useTownInfo: () => ({ office: '', hotline: '0917 555 0101', shelters: [], numbers: [] }),
}))
vi.mock('../hooks/useReporterContact', () => ({ useReporterContact: () => data.caller }))
vi.mock('../data/useIncident', () => ({
  useIncident: (id: string) =>
    (data.live as ReturnType<typeof live>).incidents.find((one) => one.id === id) ?? null,
  useTeamsSentTo: () => (data.live as ReturnType<typeof live>).teams,
  usePhotos: () => data.photos,
  useWhereabouts: () => new Map(),
  useJoined: () => data.joined,
}))
vi.mock('../data/actions', () => {
  const ok = () => vi.fn(() => Promise.resolve())
  data.actions = {
    confirmReal: ok(),
    sendTeams: vi.fn((_: string, uids: string[]) =>
      Promise.resolve({
        sent: uids.map((uid) => ({ uid, dispatchId: uid })),
        failed: [],
        unknown: [],
      }),
    ),
    stopTeam: ok(),
    markHandled: ok(),
    openAgain: ok(),
    markTold: ok(),
    answerSos: ok(),
    separateReport: ok(),
    setPlace: vi.fn(() => Promise.resolve({ eventId: 'e1' })),
    putPlaceBack: ok(),
    leaveShiftNote: vi.fn(() => Promise.resolve({ notes: [] })),
    gotShiftNote: vi.fn(() => Promise.resolve({ notes: [] })),
    wasSent: vi.fn(() => Promise.resolve(null)),
    loadHistory: vi.fn(() =>
      Promise.resolve([{ at: Date.now(), what: 'verified', who: 'Ana Reyes' }]),
    ),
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
    askNearby: vi.fn(() => Promise.resolve({ askId: 'a1', hasRung: true })),
    watchCamera: vi.fn(() => new Promise(() => undefined)),
    loadTeamPhoto: vi.fn(() => Promise.resolve('data:image/webp;base64,AA==')),
  }
  return data.actions
})
// Leaflet needs a real browser; the walk-through in the browser covers the map.
vi.mock('../screens/incidents/IncidentMap', () => ({ default: () => null }))
const FOUND = { lat: 14.12, lng: 122.96 }
vi.mock('../screens/incidents/PlaceMap', () => ({
  default: ({ onMove }: { onMove: (place: typeof FOUND) => void }) => (
    <button
      type="button"
      onClick={() => {
        onMove(FOUND)
      }}
    >
      Drag the map
    </button>
  ),
}))

beforeEach(() => {
  vi.clearAllMocks()
  data.caller = { value: '+639175550199', before: [] }
  data.photos = { value: [] }
  // The sound itself is tested in useAlarm.test.ts.
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'suspended'
      resume = () => Promise.resolve()
      close = () => Promise.resolve()
    },
  )
  data.joined = []
  localStorage.clear()
  sessionStorage.clear()
})

const button = (name: RegExp | string) => screen.findByRole('button', { name })

it('says that this account may not open the photos, instead of waiting for them', async () => {
  data.live = live(PROVINCE, { incidents: [incident()] })
  data.photos = { refused: true }
  open('/incidents/i1')
  expect(await screen.findByText(/cannot open the photos/)).toBeVisible()
  expect(screen.queryByText(/Getting the photos/)).toBeNull()
})

describe('a note from the last shift', () => {
  const note = (change: object = {}) => ({
    ...{ id: 'n1', at: Date.now() - 30 * MIN, byUid: 'ana', by: 'Ana Reyes' },
    ...{ words: 'The rescue boat is broken until noon.', readBy: [], ...change },
  })

  it.each([
    ['town', TOWN, '/incidents'],
    ['agency', AGENCY, '/incidents'],
    ['province', PROVINCE, '/towns'],
  ])('is on the first page of the %s until this person has read it', async (_, scope, path) => {
    const setNotes = vi.fn()
    const answer = [note({ readBy: [{ uid: scope.uid, name: 'Me', at: Date.now() }] })]
    data.actions.gotShiftNote = vi.fn().mockResolvedValue({ notes: answer })
    data.live = live(scope, { notes: [note()], setNotes })
    const { user } = open(path)
    const notes = within(await screen.findByRole('region', { name: 'From the last shift' }))
    expect(notes.getByText(/Ana Reyes left a note/)).toBeVisible()
    expect(notes.getByText('The rescue boat is broken until noon.')).toBeVisible()
    await user.click(notes.getByRole('button', { name: 'Got it' }))
    expect(data.actions.gotShiftNote).toHaveBeenCalledWith('n1')
    await waitFor(() => {
      expect(setNotes).toHaveBeenCalledWith(answer)
    })
    cleanup()

    const read = [{ uid: scope.uid, name: 'Me', at: Date.now() }]
    data.live = live(scope, { notes: [note({ readBy: read })] })
    open(path)
    await screen.findByRole('navigation', { name: 'Main' }).catch(() => undefined)
    expect(screen.queryByRole('region', { name: 'From the last shift' })).toBeNull()
  })

  it('takes one small box, however many there are', async () => {
    const second = note({ id: 'n2', words: 'Use the coast guard boat.', at: 5 })
    data.live = live(TOWN, { notes: [note(), second] })
    const { user } = open('/incidents')
    expect(await screen.findByText('The rescue boat is broken until noon.')).toBeVisible()
    expect(screen.queryByText('Use the coast guard boat.')).toBeNull()
    await user.click(await button('Read all 2'))
    expect(await screen.findByText('Use the coast guard boat.')).toBeVisible()
  })

  it('is written in a moment, and the writer sees who has read it', async () => {
    const readBy = [{ uid: 'ben', name: 'Ben Cruz', at: Date.now() }]
    data.live = live(TOWN, { notes: [note({ byUid: TOWN.uid, readBy })] })
    const { user } = open('/incidents')
    expect(await screen.findByText(/You left a note/)).toBeVisible()
    expect(screen.getByText(/Read by Ben Cruz/)).toBeVisible()
    await user.click(await button('Note for the next shift'))
    await user.type(screen.getByRole('textbox'), 'Call the school at 6.')
    await user.click(await button('Leave the note'))
    expect(data.actions.leaveShiftNote).toHaveBeenCalledWith('Call the school at 6.')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })
})

describe('when the server is not heard', () => {
  const dead = (heardAt = Date.now() - 10 * MIN) => ({
    stale: true,
    line: { heardAt, down: true },
  })

  it.each([
    ['town', TOWN, '/incidents', 'No open incidents.'],
    ['agency', AGENCY, '/incidents', 'No town needs you right now.'],
    ['province', PROVINCE, '/towns', 'No town is behind'],
  ])('never tells the %s that nothing is open', async (_, scope, path, calm) => {
    data.live = live(scope, dead())
    open(path)
    expect((await screen.findAllByText(/^We cannot see/))[0]).toBeVisible()
    expect(screen.queryByText(calm)).toBeNull()
    expect(screen.getByText(/No connection. This may be old/)).toHaveTextContent(/last update/)
  })

  it('shows a dash, not a zero, for a town it cannot see', async () => {
    data.live = live(PROVINCE, dead())
    open('/towns')
    const [town] = await screen.findAllByText('To check')
    expect(town?.parentElement).toHaveTextContent('–')
  })

  it('says after ten seconds that the server cannot be reached', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    data.live = live(TOWN, { ready: false })
    open('/incidents')
    expect(await screen.findByText('Getting the latest reports…')).toBeVisible()
    await vi.advanceTimersByTimeAsync(10_500)
    expect(await screen.findByText('We cannot reach the server.')).toBeVisible()
    expect(await button('Try again')).toBeVisible()
    vi.useRealTimers()
  })

  it('does not call someone silent whose answer it cannot hear', async () => {
    const late = team({ answerBy: Date.now() - MIN, unheard: 'lost' })
    data.live = live(TOWN, {
      ...dead(),
      incidents: [incident({ status: 'assigned' })],
      teams: [late],
    })
    open('/incidents/i1')
    const said = /We do not know if Responder ana answered. Call them/
    expect((await screen.findAllByText(said))[0]).toBeVisible()
    expect(screen.queryByText(/did not answer/i)).toBeNull()
    expect(screen.getAllByText(/Call Responder ana/)[0]).toBeVisible()
  })

  it.each([
    ['town', TOWN, incident({ status: 'verified' }), /^Send Responder ana/],
    ['agency', AGENCY, undefined, /^Yes\. Send Responder ana/],
  ])('says to the %s that a send may not have gone out', async (_, scope, one, send) => {
    data.live = live(scope, {
      ...dead(),
      incidents: one ? [one] : [],
      requests: one ? [] : [request()],
      responders: [person('ana')],
    })
    vi.mocked(data.actions.sendTeams as () => Promise<void>).mockReturnValueOnce(
      new Promise(() => undefined),
    )
    const { user } = open('/incidents/i1')
    await user.click(await button(send))
    const said = await screen.findByText('We do not know if this went out. Call Responder ana.')
    expect(said).toBeVisible()
    expect(screen.queryByText(/Keep this page open/)).toBeNull()
  })

  it('says on the town card that the details have not arrived', async () => {
    const { place: _, ...half } = incident({ partial: true, changedAt: Date.now() - 30 * MIN })
    data.live = live(PROVINCE, { incidents: [half] })
    open('/towns')
    expect(await screen.findByText('Getting the details…')).toBeVisible()
  })

  it('gives no danger level before it knows who is in danger', async () => {
    const { place: _, ...half } = incident({ partial: true })
    data.live = live(TOWN, { incidents: [half, incident({ id: 'i2' })] })
    const { user } = open('/incidents/i1')
    expect(await screen.findByText(/We do not know yet if people are/)).toBeVisible()
    const row = document.querySelector('[data-incident-id="i1"]')
    expect(row).toHaveTextContent('Getting the details…')
    expect(row).not.toHaveTextContent(/danger/)
    expect(screen.queryByRole('button', { name: 'Move the pin' })).toBeNull()
    expect(await button(/^It is real\. Send/)).toBeEnabled()
    await user.click(await button('Same as another'))
    expect(screen.queryByRole('button', { name: 'Join them' })).toBeNull()
  })
})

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

  it('never shows someone who went silent as still having time', async () => {
    const late = team({ sentAt: Date.now() - 6 * MIN, answerBy: Date.now() - MIN })
    const next = team({ dispatchId: 'd2', responderUid: 'ben', status: 'pending' })
    data.live = live(TOWN, {
      incidents: [incident({ status: 'assigned' })],
      teams: [late, next],
    })
    open('/incidents/i1')
    const card = await screen.findByRole('region', { name: 'Next step' })
    expect(within(card).getByRole('heading')).toHaveTextContent(
      'Waiting for Responder ben to answer',
    )
    expect(card).toHaveTextContent('Responder ana did not answer.')
    // The one still waited for comes first and large. The silent one may still pick up.
    const calls = within(card).getAllByRole('link')
    expect(calls.map((link) => /Responder \w+/.exec(link.textContent)?.[0]).sort()).toEqual([
      'Responder ana',
      'Responder ben',
    ])
    expect(
      screen.getByText(/Responder ana: did not answer. Responder ben: waiting for an answer/),
    ).toBeInTheDocument()
  })

  it('calls two silent people what they are, and lets the office call both', async () => {
    const late = { sentAt: Date.now() - 6 * MIN, answerBy: Date.now() - MIN }
    data.live = live(TOWN, {
      incidents: [incident({ status: 'assigned' })],
      teams: [team(late), team({ ...late, dispatchId: 'd2', responderUid: 'ben' })],
    })
    open('/incidents/i1')
    const card = await screen.findByRole('region', { name: 'Next step' })
    expect(within(card).getByRole('heading')).toHaveTextContent(
      'Responder ana and Responder ben did not answer. Send someone else',
    )
    expect(within(card).getAllByRole('link', { name: /Call Responder/ })).toHaveLength(2)
    expect(document.body).not.toHaveTextContent('could not go')
  })

  it('says when the pin is not where the people are, and never blocks sending', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ doubt: 'caller', landmark: 'Tapat ng Shell' })],
    })
    const { user } = open('/incidents/i1')
    const warning = await screen.findByRole('region', { name: 'Place not sure' })
    expect(warning).toHaveTextContent('The caller is not with them')
    expect(screen.getByText('Near: Tapat ng Shell')).toBeVisible()
    expect(screen.queryByText('Nearest')).toBeNull()
    expect(await button(/It is real. Send Responder/)).toBeEnabled()

    await user.click(within(warning).getByRole('button', { name: 'Set the place' }))
    const dialog = await screen.findByRole('dialog', { name: 'Where are they?' })
    expect(within(dialog).getByRole('button', { name: 'Save the words only' })).toBeDisabled()
    const words = within(dialog).getByRole('textbox')
    await user.clear(words)
    await user.type(words, 'Likod ng simbahan')
    await user.click(within(dialog).getByRole('button', { name: 'Save the words only' }))
    expect(data.actions.setPlace).toHaveBeenLastCalledWith('i1', 'Likod ng simbahan', undefined)
  })

  it('moves the pin to where the citizen says they are', async () => {
    data.live = live(TOWN, { incidents: [incident({ doubt: 'town' })] })
    const { user } = open('/incidents/i1')
    await user.click(await button('Set the place'))
    await user.click(await button('Drag the map'))
    // A map moves by accident too, so only a person says that the pin is right.
    const right = screen.getByRole('checkbox', { name: 'The pin is on the right place' })
    expect(right).not.toBeChecked()
    expect(await button('Save the words only')).toBeDisabled()
    await user.click(right)
    await user.click(await button('Save this place'))
    expect(data.actions.setPlace).toHaveBeenLastCalledWith('i1', '', FOUND)
    await user.click(await button('Put it back'))
    expect(data.actions.putPlaceBack).toHaveBeenCalledWith('i1', 'e1')
  })

  it('never moves a good pin when only the words are new', async () => {
    data.live = live(TOWN, { incidents: [incident({ place: { lat: 14.11, lng: 122.95 } })] })
    const { user } = open('/incidents/i1')
    await user.click(await button('Move the pin'))
    await user.click(await button('Drag the map'))
    await user.type(within(await screen.findByRole('dialog')).getByRole('textbox'), 'Pulang gate')
    await user.click(await button('Save the words only'))
    expect(data.actions.setPlace).toHaveBeenLastCalledWith('i1', 'Pulang gate', undefined)
  })

  it('asks before it saves a place far from the town', async () => {
    data.live = live(TOWN, { incidents: [incident({ townId: 'capalonga', doubt: 'town' })] })
    const { user } = open('/incidents/i1')
    await user.click(await button('Set the place'))
    await user.click(await button('Drag the map'))
    await user.click(screen.getByRole('checkbox', { name: 'The pin is on the right place' }))
    await user.click(await button('Save this place'))
    const dialog = await screen.findByRole('dialog', { name: 'Is this place right?' })
    expect(dialog).toHaveTextContent('km from the middle of Capalonga')
    expect(data.actions.setPlace).not.toHaveBeenCalled()
    await user.click(await button('Yes, save this place'))
    expect(data.actions.setPlace).toHaveBeenCalledWith('i1', '', FOUND)
  })

  it('puts a wrong place back from the history', async () => {
    vi.mocked(loadHistory).mockResolvedValueOnce([
      {
        at: Date.now(),
        what: 'place_set',
        who: 'Ana Reyes',
        movedKm: 0.415,
        putBack: { change: 'e7', seen: 'e7', undo: true },
      },
    ])
    data.live = live(TOWN, { incidents: [incident()] })
    const { user } = open('/incidents/i1')
    await user.click(await screen.findByText(/Everything that happened/))
    expect(await screen.findByText(/set the place on the map, moved 400 m/)).toBeVisible()
    await user.click(await button('Put the old place back'))
    expect(data.actions.putPlaceBack).toHaveBeenCalledWith('i1', 'e7', 'e7')
  })

  it('puts an older place back from the line where the report came in', async () => {
    vi.mocked(loadHistory).mockResolvedValueOnce([
      {
        ...{ at: Date.now(), what: 'report_submitted' },
        putBack: { change: 'e1', seen: 'e7', undo: false },
      },
    ])
    data.live = live(TOWN, { incidents: [incident()] })
    const { user } = open('/incidents/i1')
    await user.click(await screen.findByText(/Everything that happened/))
    await user.click(await button('Put this place back'))
    expect(data.actions.putPlaceBack).toHaveBeenCalledWith('i1', 'e1', 'e7')
  })

  it('asks to call a team that does not know that people are trapped', async () => {
    const tell = { at: 7, what: ['trapped', 'place'] as const }
    data.live = live(TOWN, {
      incidents: [incident({ status: 'assigned' })],
      teams: [team({ status: 'en_route', tell: { ...tell, what: [...tell.what] } })],
    })
    const { user } = open('/incidents/i1')
    const box = await screen.findByRole('region', { name: 'Tell Responder ana' })
    expect(box).toHaveTextContent('People are trapped now. The place has changed')
    expect(within(box).getByRole('link', { name: /Call Responder ana/ })).toBeVisible()
    // It is one call. Nobody is asked to send someone else.
    expect(screen.queryByText('Nobody else is needed')).toBeNull()
    expect(await button('Send another team')).toBeVisible()
    await user.click(await button('They know'))
    expect(data.actions.markTold).toHaveBeenCalledWith('d1', 7)
  })

  it('shows what each joined caller said about the people', async () => {
    data.joined = [
      incident({
        id: 'i2',
        lifeSafety: { trapped: true, injured: false, peopleNeedingHelp: 3, peoplePosition: 'roof' },
      }),
    ]
    data.live = live(TOWN, { incidents: [incident()] })
    open('/incidents/i1')
    const joined = await screen.findByRole('region', { name: 'Joined reports' })
    expect(joined).toHaveTextContent('People trapped. 3 need help. On the roof')
    data.joined = []
  })

  it('gives no distance to a doubtful pin when joining, and sets those reports apart', async () => {
    const place = { lat: 14.11, lng: 122.95 }
    data.live = live(TOWN, {
      incidents: [
        incident({ place }),
        incident({ id: 'i2', place }),
        incident({ id: 'i3', place, doubt: 'town', landmark: 'Tapat ng Shell' }),
      ],
    })
    const { user } = open('/incidents/i1')
    await user.click(await button(/Compare and join/))
    const rows = within(await screen.findByRole('dialog')).getAllByRole('checkbox')
    const texts = rows.map((row) => row.closest('label')?.textContent)
    expect(texts[0]).toContain('under 100 m away')
    expect(texts[1]).toMatch(/Near: Tapat ng Shell.*Place not sure.*distance not known/)
    expect(rows[1]).not.toBeChecked()
    expect(screen.getByText(/We cannot tell how far these are/)).toBeVisible()
  })

  it('says before joining what the joined incident will say', async () => {
    const place = { lat: 14.11, lng: 122.95 }
    const hurt = { trapped: false, injured: true, peopleNeedingHelp: 5 }
    const trapped = { trapped: true, injured: false, peopleNeedingHelp: 3 }
    data.live = live(TOWN, {
      incidents: [
        incident({ place, lifeSafety: hurt }),
        incident({ id: 'i2', place, lifeSafety: trapped }),
      ],
    })
    const { user } = open('/incidents/i1')
    await user.click(await button(/Compare and join/))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('checkbox'))
    expect(dialog).toHaveTextContent('people trapped and hurt. 5 need help')
  })

  describe('joining reports that mean different places', () => {
    const trapped = { trapped: true, injured: false, peopleNeedingHelp: 3 }
    const lost = { lifeSafety: trapped, doubt: 'caller' as const, barangay: '', landmark: 'Shell' }
    const near = incident({ id: 'i2', place: { lat: 14.11, lng: 122.95 }, barangay: 'Lag-on' })
    const compare = async () => {
      data.live = live(TOWN, { incidents: [incident(lost), near] })
      const { user } = open('/incidents/i1')
      await user.click(await button('Same as another'))
      const dialog = within(await screen.findByRole('dialog'))
      expect(dialog.queryByRole('radio')).toBeNull()
      await user.click(dialog.getByRole('checkbox'))
      await user.click(dialog.getByRole('button', { name: 'Next: the place' }))
      const title = 'Where are the people who need help?'
      const ask = within(await screen.findByRole('dialog', { name: title }))
      expect(ask.getByRole('radio', { name: /We do not know yet/ })).toBeChecked()
      return { user, dialog: ask }
    }

    it('leaves the place in doubt when nobody knows', async () => {
      const { user, dialog } = await compare()
      await user.click(dialog.getByRole('button', { name: 'Join them' }))
      expect(data.actions.joinReports).toHaveBeenCalledWith('i1', ['i2'], undefined)
    })

    it('uses the pin that a person chose', async () => {
      const { user, dialog } = await compare()
      await user.click(dialog.getByRole('radio', { name: /Lag-on, Daet/ }))
      await user.click(dialog.getByRole('button', { name: 'Join them' }))
      expect(data.actions.joinReports).toHaveBeenCalledWith('i1', ['i2'], 'i2')
    })
  })

  it('says who did not answer after someone else said yes', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ status: 'assigned' })],
      teams: [
        team({ sentAt: Date.now() - 6 * MIN, answerBy: Date.now() - MIN }),
        team({ dispatchId: 'd2', responderUid: 'ben', status: 'accepted' }),
      ],
    })
    open('/incidents/i1')
    const card = await screen.findByRole('region', { name: 'Next step' })
    expect(within(card).getByRole('heading')).toHaveTextContent('Responder ben said yes')
    expect(card).toHaveTextContent('Responder ana did not answer.')
    expect(card).not.toHaveTextContent('Still waiting')
  })

  it('names and calls someone from another town, whom it cannot look up', async () => {
    const leo = { uid: 'leo', name: 'FO1 Leo Cruz', phone: '+639171230009' }
    data.live = live(TOWN, {
      incidents: [incident({ status: 'assigned' })],
      teams: [team({ responderUid: 'leo', person: leo })],
    })
    open('/incidents/i1')
    const card = await screen.findByRole('region', { name: 'Next step' })
    expect(card).toHaveTextContent('Waiting for FO1 Leo Cruz to answer')
    expect(within(card).getByRole('link')).toHaveAttribute('href', 'tel:+639171230009')
  })

  it('puts an SOS above everything else to act on', async () => {
    const trapped = incident({
      id: 'i2',
      status: 'verified',
      lifeSafety: { trapped: true, injured: false },
    })
    data.live = live(TOWN, {
      incidents: [incident({ status: 'on_scene' }), trapped],
      teams: [team({ status: 'on_scene' })],
      sos: [team({ status: 'on_scene', sosAt: Date.now() })],
    })
    open('/incidents')
    const list = await screen.findByRole('region', { name: 'Act now' })
    expect(within(list).getAllByRole('link')[0]).toHaveAttribute('href', '/incidents/i1')
  })

  it('can still send help when the call for it came together with "done"', async () => {
    const asked = { backupAt: Date.now() - MIN, backupReason: 'Ambulance' }
    const done = { status: 'resolved', sentAt: Date.now() - 60 * MIN, changedAt: Date.now() }
    data.live = live(TOWN, {
      incidents: [incident({ status: 'resolved' })],
      teams: [team({ ...done, ...asked })],
    })
    const { user } = open('/incidents/i1')
    const card = await screen.findByRole('region', { name: 'Next step' })
    expect(card).toHaveTextContent('Responder ana needs: Ambulance. Send help')
    await user.click(await button(/Open it again to send help/))
    expect(data.actions.openAgain).toHaveBeenCalledWith(
      expect.anything(),
      'The team asked for more help: Ambulance',
    )
  })

  it('warns that an SOS stays open when the incident is closed', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ status: 'resolved' })],
      sos: [team({ status: 'resolved', sosAt: Date.now() })],
    })
    const { user } = open('/incidents/i1')
    await user.click(await button(/Close this incident/))
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'Responder ana pressed SOS and nobody has answered it',
    )
  })

  it('writes the danger level in words, in the list and on the incident', async () => {
    data.live = live(TOWN, { incidents: [incident({ severity: 'high' })] })
    open('/incidents/i1')
    expect(await screen.findAllByText('High danger')).toHaveLength(2)
  })

  it('can replace or stop a team that is on its way', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ status: 'assigned' })],
      teams: [team({ status: 'en_route' })],
    })
    const { user } = open('/incidents/i1')
    await user.click(await button(/^Stop this team/))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^Stop/ }))
    await waitFor(() => {
      expect(data.actions.stopTeam).toHaveBeenCalled()
    })
  })

  it('keeps the names still while someone is replaced, and keeps both on the page', async () => {
    const other = { responderUid: 'ben', agencyId: 'bfp' }
    data.live = live(TOWN, {
      incidents: [incident({ status: 'assigned' })],
      teams: [
        team({ status: 'en_route' }),
        team({ dispatchId: 'd0', responderUid: 'cel', status: 'superseded', replacedBy: other }),
      ],
      responders: [person('ana'), person('ben'), person('cel', { availability: 'busy' })],
    })
    let finish: () => void = () => undefined
    const answer = new Promise<void>((resolve) => {
      finish = resolve
    })
    vi.mocked(data.actions.replaceTeam as () => Promise<void>).mockReturnValueOnce(answer)
    const { user } = open('/incidents/i1')
    expect(await screen.findByText(/Replaced by Responder ben/)).toBeVisible()
    await user.click(await button('Replace'))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Send Responder ben' }))
    expect(await within(dialog).findByText('Sending Responder ben…')).toBeVisible()
    expect(within(dialog).queryByRole('radio')).toBeNull()
    finish()
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  it('moves the keyboard to the incident that was opened', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    open('/incidents/i1')
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Fire' })).toHaveFocus()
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
      expect(data.actions.joinReports).toHaveBeenCalledWith('i1', ['i2', 'i3'], undefined)
    })
  })

  it('shows an SOS on every page', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ status: 'on_scene' })],
      sos: [team({ status: 'cancelled', sosAt: Date.now() })],
    })
    const { user } = open('/responders')
    expect(await screen.findByRole('alert')).toHaveTextContent(/Responder ana is in danger/)
    await user.click(await button('Call and answer'))
    await user.click(await button(/They are safe/))
    await waitFor(() => {
      expect(data.actions.answerSos).toHaveBeenCalledWith(
        expect.objectContaining({ dispatchId: 'd1' }),
        'safe',
      )
    })
  })

  it('says on every page that a team said no, even when another is going', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ status: 'en_route' })],
      teams: [
        team({ dispatchId: 'd0', responderUid: 'ben', status: 'en_route', sentAt: 1 }),
        team({ status: 'declined' }),
      ],
    })
    const { user } = open('/responders')
    expect(await screen.findByText('Responder ana said no.')).toBeVisible()
    await user.click(await screen.findByRole('link', { name: 'Open' }))
    await user.click(await button('Nobody else is needed'))
    await waitFor(() => {
      expect(data.actions.markHandled).toHaveBeenCalledWith([{ kind: 'team', id: 'd1' }])
    })
  })

  it('never says help is coming before the team has answered', async () => {
    data.live = live(TOWN, { incidents: [incident({ status: 'assigned' })], teams: [team()] })
    open('/incidents/i1')
    expect(await screen.findByText('Waiting for Responder ana to answer')).toBeVisible()
    expect(screen.queryByText(/on the way|help is coming/i)).toBeNull()
  })

  it('confirms the report before it asks an agency', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    const { user } = open('/incidents/i1')
    await user.click(await button('It is real. Ask an agency'))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'It is real. Ask BFP' }))
    await waitFor(() => {
      expect(data.actions.askAgency).toHaveBeenCalled()
    })
    expect(data.actions.confirmReal).toHaveBeenCalled()
  })

  it('takes a joined report out again', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    data.joined = [incident({ id: 'i7', description: 'Ibang bahay ito.' })]
    const { user } = open('/incidents/i1')
    expect(await screen.findByText(/Ibang bahay ito/)).toBeVisible()
    await user.click(await button('Separate'))
    await waitFor(() => {
      expect(data.actions.separateReport).toHaveBeenCalledWith('i7')
    })
  })

  it('opens a report again that was marked not real', async () => {
    data.live = live(TOWN, { incidents: [incident({ status: 'cancelled_false_report' })] })
    const { user } = open('/incidents/i1')
    await user.click(await button('Open it again'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Write why first.')).toBeVisible()
    await user.type(within(dialog).getByRole('textbox'), 'Tumawag ulit.')
    await user.click(within(dialog).getByRole('button', { name: /^Open/ }))
    await waitFor(() => {
      expect(data.actions.reopenIncident).toHaveBeenCalled()
    })
  })

  it('shows who did what', async () => {
    data.live = live(TOWN, { incidents: [incident()] })
    const { user } = open('/incidents/i1')
    await user.click(await screen.findByText(/Everything that happened/))
    expect(await screen.findByText('Ana Reyes confirmed it is real')).toBeInTheDocument()
  })

  it('finds out what happened when the connection dropped during a send', async () => {
    data.live = live(TOWN, { incidents: [incident({ status: 'verified' })] })
    vi.mocked(data.actions.sendTeams as () => Promise<unknown>).mockResolvedValueOnce({
      sent: [],
      failed: [],
      unknown: [{ uid: 'ana', incidentId: 'i1', idempotencyKey: 'k' }],
    })
    const { user } = open('/incidents/i1')
    await user.click(await button(/^Send Responder ana/))
    expect(await screen.findByText('Responder ana was not sent. Send again.')).toBeVisible()
  })

  it('says so when the connection is gone', async () => {
    data.live = live(TOWN, { stale: true })
    open('/incidents')
    expect(await screen.findByText(/No connection/)).toBeVisible()
  })

  it.each(['warnings', 'shelters', 'map', 'posts', 'hotline'])(
    'opens public info: %s',
    async (tab) => {
      data.live = live(TOWN, { incidents: [incident({ isPublic: true, status: 'verified' })] })
      open(`/public?show=${tab}`)
      expect(await screen.findByRole('heading', { level: 1 })).toBeVisible()
    },
  )

  it('takes a responder off duty', async () => {
    data.live = live(TOWN, {
      responders: [person('ana'), person('cel', { paused: true, active: false })],
    })
    const { user } = open('/responders')
    await user.click(await screen.findByText('Responder ana'))
    expect(await screen.findByText('Responder cel')).toBeVisible()
  })

  it('says that a returned account is off duty, and puts them on duty at once', async () => {
    data.live = live(TOWN, {
      responders: [person('cel', { agencyId: 'mdrrmo-daet', paused: true, active: false })],
    })
    const { user } = open('/responders')
    await user.click(await button(/Responder cel/))
    await user.click(await button('Turn the account back on'))
    expect(
      await screen.findByText('Responder cel can sign in again. They are off duty.'),
    ).toBeVisible()
    await user.click(await button('Put on duty'))
    expect(data.actions.setDuty).toHaveBeenCalledWith('cel', true)
    expect(await screen.findByText('Responder cel is ready to go.')).toBeVisible()
  })

  it('finds what an agency was sent to without being asked', async () => {
    const about = { type: 'flood', severity: 'high', town: 'Daet', barangay: 'Lag-on' } as const
    data.live = live(AGENCY, { teams: [team({ incident: about })] })
    const { user } = open('/responders')
    await user.click(await button(/^Find/))
    const dialog = within(await screen.findByRole('dialog'))
    await user.type(dialog.getByRole('combobox'), 'lag-on')
    expect(dialog.getByRole('option', { name: /Flood, Lag-on, Daet/ })).toBeVisible()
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

describe('an SOS', () => {
  const inDanger = { status: 'on_scene', sosAt: 5 }

  it.each([
    ['town', TOWN],
    ['agency', AGENCY],
  ])('is seen as soon as the %s opens the incident', async (_, scope) => {
    const own = team(inDanger)
    const incidents = [incident({ status: 'on_scene' })]
    data.live = live(scope, { incidents, teams: [own], sos: [own] })
    const { user } = open('/responders')
    await user.click(await screen.findByRole('link', { name: 'Open' }))
    await waitFor(() => {
      expect(data.actions.answerSos).toHaveBeenCalledWith(own, 'seen')
    })
    await user.click(await screen.findByText('Teams'))
    expect(data.actions.answerSos).toHaveBeenCalledTimes(1)
  })

  it('is not sent again when another desk has seen it', async () => {
    const own = team({ ...inDanger, sosSeen: true })
    data.live = live(TOWN, { incidents: [incident()], teams: [own], sos: [own] })
    open('/incidents/i1')
    expect(await screen.findByText('Teams')).toBeVisible()
    expect(data.actions.answerSos).not.toHaveBeenCalled()
  })
})

describe('a team that needs more help', () => {
  const need = (backupReason: string) => {
    const own = team({ status: 'on_scene', backupAt: Date.now(), backupReason })
    data.live = live(TOWN, { incidents: [incident({ status: 'on_scene' })], teams: [own] })
    open('/incidents/i1')
  }

  it('says what they need, and picks nobody who does not bring it', async () => {
    need('Police')
    expect(await screen.findByText('Responder ana needs: Police. Send help')).toBeVisible()
    expect(screen.getByText('They need: “Police”')).toBeVisible()
    expect(screen.queryByRole('button', { name: /^Send Responder/ })).toBeNull()
  })

  it('asks the agency that brings it, and tells them what is needed', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ status: 'on_scene', type: 'accident' })],
      teams: [team({ status: 'on_scene', backupAt: Date.now(), backupReason: 'Firefighters' })],
    })
    const { user } = open('/incidents/i1')
    await user.click(await button('Ask an agency'))
    await user.click(await button('Ask BFP'))
    await waitFor(() => {
      expect(data.actions.askAgency).toHaveBeenCalledWith('i1', 'bfp', 'Needed: Firefighters')
    })
  })

  describe('when nobody at the agency has the app open', () => {
    const agencies = new Map([
      [
        'bfp',
        { id: 'bfp', name: 'Bureau of Fire Protection', code: 'BFP', phone: '(054) 721-0911' },
      ],
    ])
    const quiet = { bfp: Date.now() - 180 * MIN }

    it('says so before they ask, with the number to call', async () => {
      data.live = live(TOWN, { incidents: [incident()], agencies, agenciesSeen: quiet })
      const { user } = open('/incidents/i1')
      await user.click(await button('It is real. Ask an agency'))
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.getByText(/Nobody at BFP has this app open\. Last seen 3 h/)).toBeVisible()
      expect(dialog.getByRole('link', { name: /Call BFP/ })).toHaveAttribute(
        'href',
        'tel:0547210911',
      )
      expect(dialog.getByRole('button', { name: 'It is real. Ask BFP' })).toBeEnabled()
    })

    it('says so beside a request that nobody has answered', async () => {
      data.live = live(TOWN, {
        ...{ incidents: [incident({ status: 'verified' })], requests: [request()] },
        agenciesSeen: {},
      })
      open('/incidents/i1')
      expect(
        await screen.findByText(/We have not seen anyone at BFP open this app\./),
      ).toBeVisible()
      expect(screen.getByText(/No number is saved for them/)).toBeVisible()
    })

    it('claims nothing while it is not known', async () => {
      data.live = live(TOWN, {
        ...{ incidents: [incident({ status: 'verified' })], requests: [request()] },
        agenciesSeen: undefined,
      })
      open('/incidents/i1')
      expect(await screen.findByRole('list', { name: 'Agencies asked' })).toBeVisible()
      expect(screen.queryByText(/Nobody at BFP/)).toBeNull()
    })
  })

  it('lets a person choose the agency when it is not known who brings it', async () => {
    data.live = live(TOWN, {
      incidents: [incident({ status: 'on_scene' })],
      teams: [team({ status: 'on_scene', backupAt: Date.now(), backupReason: 'Ambulance' })],
    })
    const { user } = open('/incidents/i1')
    await user.click(await button('Ask an agency'))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText('Choose an agency.')).toBeVisible()
    expect(dialog.getByRole('button', { name: 'Ask an agency' })).toBeDisabled()
    expect(dialog.getByDisplayValue('Needed: Ambulance')).toBeVisible()
    await user.selectOptions(dialog.getByLabelText('Agency'), 'bfp')
    expect(dialog.getByRole('button', { name: 'Ask BFP' })).toBeEnabled()
  })

  it('picks somebody who brings it', async () => {
    need('Firefighters')
    expect(await button(/^Send Responder ben/)).toBeVisible()
  })
})

describe('the camera of a team', () => {
  const on = { status: 'on_scene', camera: { on: true, at: Date.now() } }
  const show = (change: Partial<Team>) => {
    data.live = live(TOWN, { incidents: [incident()], teams: [team(change)] })
  }

  it('can be watched while it is on, and says when it was turned off', async () => {
    show(on)
    const { user } = open('/incidents/i1')
    expect(await screen.findByText(/^Camera on since/)).toBeVisible()
    await user.click(await button('Watch'))
    expect(screen.getByLabelText('What Responder ana sees now')).toBeInTheDocument()
    expect(screen.getByText('Getting the picture from Responder ana…')).toBeVisible()
    expect(data.actions.watchCamera).toHaveBeenCalledWith('d1', expect.any(String), undefined)
    await user.click(await button('Turn sound off'))
    expect(await button('Turn sound on')).toBeVisible()
    await user.click(await button('Full screen'))
    await user.click(await button('Leave full screen'))
    await user.click(await button('Stop watching'))
    expect(await button('Watch')).toBeVisible()
  })

  it('is found from the list, the people and Find', async () => {
    show(on)
    const { user } = open('/incidents')
    expect(await screen.findByText('Camera on')).toBeVisible()
    await user.click(await button(/^Find/))
    await user.type(await screen.findByRole('combobox'), 'camera')
    await user.click(await screen.findByRole('option', { name: /Camera of Responder ana/ }))
    expect(await button('Watch')).toBeVisible()
    cleanup()
    open('/responders')
    const watch = await screen.findByRole('link', { name: 'Camera on. Watch' })
    expect(watch).toHaveAttribute('href', '/incidents/i1#camera-d1')
  })

  it('is not there when it is off, or when the job is over', async () => {
    show({ ...on, camera: { on: false, at: 1 } })
    open('/incidents/i1')
    expect(await screen.findByText('Teams')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Watch' })).toBeNull()
    cleanup()
    show({ ...on, status: 'resolved' })
    open('/incidents/i1')
    expect(await screen.findByText('Teams')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Watch' })).toBeNull()
  })
})

describe('eyes nearby', () => {
  const asked = (words: string, change = {}) => ({
    ...{ id: 'a1', words, at: Date.now(), incidentId: 'i1' },
    ...change,
  })

  it('shows the photo of a team at its place', async () => {
    const photos = [{ id: 'p1', incidentId: 'i1', at: Date.now() }]
    data.live = live(TOWN, { incidents: [incident()], teams: [team({ photos })] })
    open('/incidents/i1')
    expect(await screen.findByAltText(/^Taken by Responder ana/)).toBeVisible()
  })

  it('asks someone nearby to look, without sending them', async () => {
    data.live = live(TOWN, { incidents: [incident()], responders: [person('ben')] })
    const { user } = open('/incidents/i1')
    await user.click(await button('Ask someone nearby to look'))
    const dialog = within(screen.getByRole('dialog'))
    await user.click(dialog.getByRole('radio', { name: /Responder ben/ }))
    await user.click(await button('Ask Responder ben'))
    expect(data.actions.askNearby).toHaveBeenCalledWith('ben', 'i1', { ready: 'see' })
    expect(data.actions.sendTeams).not.toHaveBeenCalled()
  })

  it('says it when their phone did not ring, and when no answer comes', async () => {
    vi.mocked(data.actions.askNearby as () => unknown).mockResolvedValueOnce({ hasRung: false })
    const ask = asked('Is the water still rising?', { at: Date.now() - 5 * MIN })
    data.live = live(TOWN, {
      incidents: [incident()],
      responders: [person('ben'), person('eva', { ask })],
    })
    const { user } = open('/incidents/i1')
    expect(await screen.findByText(/No answer to “Is the water still rising\?”/)).toBeVisible()
    await user.click(await button('Ask someone nearby to look'))
    const dialog = within(screen.getByRole('dialog'))
    await user.click(dialog.getByRole('radio', { name: /Responder ben/ }))
    await user.click(dialog.getByRole('radio', { name: 'My own question' }))
    expect(dialog.getByText('Write it first.')).toBeVisible()
    expect(dialog.getByLabelText('What do you want to know?')).toHaveFocus()
    await user.keyboard('Is the gate open?')
    await user.click(await button('Ask Responder ben'))
    const own = { words: 'Is the gate open?' }
    expect(data.actions.askNearby).toHaveBeenCalledWith('ben', 'i1', own)
    expect(await screen.findByText(/their phone did not ring. Call them/)).toBeVisible()
  })

  it('keeps what someone nearby saw on the page of the incident', async () => {
    const answer = { text: 'Yes', at: Date.now(), hasPhoto: true }
    const ask = asked('Can you show it from where you are?', { answer })
    data.live = live(TOWN, { incidents: [incident()], responders: [person('ben', { ask })] })
    open('/incidents/i1')
    const eyes = within(await screen.findByRole('region', { name: 'Eyes nearby' }))
    expect(eyes.getByText('was asked to look, not sent')).toBeVisible()
    expect(eyes.getByText(/^The photo is on its way/)).toBeVisible()
  })

  it('says to call when the photo does not arrive, or their phone never rang', async () => {
    const at = Date.now() - 5 * MIN
    const answer = { text: 'A photo', at, gotAt: at, hasPhoto: true }
    const late = asked('Can you show it?', { at: at - MIN, answer })
    const silent = asked('Is the road open?', { id: 'a2', noRing: true })
    data.live = live(TOWN, {
      incidents: [incident()],
      responders: [person('ben', { ask: late }), person('eva', { ask: silent })],
    })
    open('/incidents/i1')
    expect(await screen.findByText('The photo has not arrived. Call them.')).toBeVisible()
    expect(screen.getByText('Their phone did not ring. Call them.')).toBeVisible()
  })

  it('keeps an earlier answer when they are asked again', async () => {
    const answer = { text: 'No', at: Date.now(), gotAt: Date.now(), hasPhoto: false }
    const before = asked('Is the road open?', { id: 'a0', answer })
    const ben = person('ben', { ask: asked('Can you see it?'), askedBefore: [before] })
    data.live = live(TOWN, { incidents: [incident()], responders: [ben] })
    open('/incidents/i1')
    expect(await screen.findByText(/Earlier: “Is the road open\?”/)).toHaveTextContent('No')
    expect(screen.getByText(/You asked: “Can you see it\?”/)).toBeVisible()
  })
})

describe('agency admin', () => {
  it('is told that the pin may be wrong, and to ask the town', async () => {
    const asked = request()
    data.live = live(AGENCY, {
      requests: [
        { ...asked, incident: { ...asked.incident!, doubt: 'caller', landmark: 'Tapat ng Shell' } },
      ],
    })
    open('/incidents/i1')
    const warning = await screen.findByRole('region', { name: 'Place not sure' })
    expect(warning).toHaveTextContent('Call Daet MDRRMO and ask where they are')
    expect(screen.queryByRole('button', { name: 'Set the place' })).toBeNull()
    expect(screen.getByText('Near: Tapat ng Shell')).toBeVisible()
  })

  it('says yes by sending its own person', async () => {
    data.live = live(AGENCY, { requests: [request()] })
    const { user } = open('/incidents/i1')
    await user.click(await button(/^Yes\. Send Responder/))
    await waitFor(() => {
      expect(data.actions.sendTeams).toHaveBeenCalled()
    })
  })

  it('is asked again when its own person said no', async () => {
    data.live = live(AGENCY, {
      requests: [request({ status: 'accepted' })],
      teams: [team({ status: 'declined' })],
    })
    const { user } = open('/incidents/i1')
    expect(await screen.findByText(/Responder ana said no\. Send someone else/)).toBeVisible()
    await user.click(await button(/^Send Responder ben/))
    await waitFor(() => {
      expect(data.actions.sendTeams).toHaveBeenCalledWith('i1', ['ben'], 'q1')
    })
  })

  it('sends someone else when the town sent its man and he is silent', async () => {
    data.live = live(AGENCY, {
      teams: [team({ sentAt: Date.now() - 6 * MIN, answerBy: Date.now() - MIN })],
    })
    const { user } = open('/incidents/i1')
    expect(await screen.findByText('Responder ana did not answer. Send someone else')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Call Daet MDRRMO 0917 555 0101' })).toBeVisible()
    await user.click(await button(/^Send Responder ben/))
    await waitFor(() => {
      expect(data.actions.sendTeams).toHaveBeenCalledWith('i1', ['ben'], undefined)
    })
    await user.click(await button('We cannot send anyone'))
    await waitFor(() => {
      expect(data.actions.markHandled).toHaveBeenCalledWith([{ kind: 'team', id: 'd1' }])
    })
  })

  it('can send help to its own person in danger, but not excuse itself', async () => {
    const own = team({ status: 'on_scene', sosAt: Date.now() })
    data.live = live(AGENCY, { teams: [own], sos: [own] })
    open('/incidents/i1')
    expect(await screen.findByText('Responder ana pressed SOS. Send help')).toBeVisible()
    expect(await button(/^Send Responder ben/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'We cannot send anyone' })).toBeNull()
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
        incident({ townId: 'labo', town: 'Labo', changedAt: Date.now() - 30 * MIN }),
        incident({ id: 'i2' }),
      ],
    })
    open('/towns')
    expect(await screen.findByText('Labo needs help')).toBeVisible()
    expect((await screen.findAllByRole('listitem'))[0]).toHaveTextContent('Labo')
  })

  it('never says all is well in a town where nobody is watching', async () => {
    const townsSeen = { daet: Date.now() - 180 * MIN }
    data.live = live(PROVINCE, { incidents: [incident()], townsSeen })
    open('/towns')
    expect(await screen.findByText('Nobody is watching Daet')).toBeVisible()
    expect(screen.getByText('Admin last seen 3 hr ago. Call them')).toBeVisible()
  })

  it('says what each town still has to set up before the next storm', async () => {
    data.live = live(PROVINCE, {})
    const { user } = open('/towns')
    await user.click(await screen.findByText('Before the next storm'))
    const [town] = await screen.findAllByRole('heading', { name: 'Basud' })
    const gaps = within(town!.closest('li')!)
    expect(gaps.getByRole('link', { name: 'Nobody has an office account' })).toBeVisible()
    expect(gaps.getByRole('link', { name: 'No responders yet' })).toHaveAttribute(
      'href',
      '/responders?town=basud',
    )
    expect(gaps.queryByText(/hotline/)).toBeNull()
    expect(gaps.getByText('No phone from that town rings for a warning yet')).toBeVisible()
    expect(screen.getAllByText(/No phone from that town rings/)).toHaveLength(1)
  })
})
