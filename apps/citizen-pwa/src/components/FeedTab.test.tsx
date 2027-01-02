import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const {
  mockMe,
  mockUpdates,
  mockIncidents,
  mockAlerts,
  mockCreate,
  mockReport,
  mockHasFirebaseConfig,
  mockUseOnlineStatus,
} = vi.hoisted(() => ({
  mockMe: vi.fn(),
  mockUpdates: vi.fn(),
  mockIncidents: vi.fn(),
  mockAlerts: vi.fn(),
  mockCreate: vi.fn(),
  mockReport: vi.fn(),
  mockHasFirebaseConfig: vi.fn(),
  mockUseOnlineStatus: vi.fn(),
}))

vi.mock('../hooks/useSituationUpdates.js', () => ({
  useSituationUpdates: () => mockUpdates() as unknown,
}))
vi.mock('../hooks/usePublicIncidents.js', () => ({
  usePublicIncidents: (...args: unknown[]) => mockIncidents(...args) as unknown,
}))
vi.mock('../hooks/useAlerts.js', () => ({ useAlerts: () => mockAlerts() as unknown }))
vi.mock('../hooks/useMe.js', () => ({ useMe: () => mockMe() as unknown }))
vi.mock('../services/situation-updates.js', () => ({
  createSituationUpdate: (update: unknown) => mockCreate(update) as unknown,
  reportSituationUpdate: (...args: unknown[]) => mockReport(...args) as unknown,
}))
vi.mock('../services/firebase.js', () => ({
  hasFirebaseConfig: () => mockHasFirebaseConfig() as unknown,
}))
vi.mock('../hooks/useOnlineStatus.js', () => ({
  useOnlineStatus: () => mockUseOnlineStatus() as unknown,
}))

import { FeedTab } from './FeedTab'
import { setHomeTown } from '../hooks/useHomeTown.js'
import { setLanguage } from '../hooks/useLanguage.js'

const DRAFT_KEY = 'bantayog_situation_update_draft'

const EMERGENCY = {
  alerts: [
    {
      id: 'a1',
      title: 'Signal No. 3',
      body: 'Evacuate now.',
      severity: 'high',
      publishedAt: Date.now() - 60_000,
      publishedBy: 'mdrrmo',
      municipalityIds: ['daet'],
    },
  ],
  loading: false,
  error: null,
}

const INCIDENT = {
  id: 'inc-1',
  reportType: 'flood',
  severity: 'high',
  status: 'verified',
  barangayId: 'Bagasbas',
  municipalityLabel: 'Daet',
  publicLocation: { lat: 14.1, lng: 122.9 },
  submittedAt: Date.now() - 5 * 60_000,
}

/** One moment for all: a clock that ticks between two posts would change their order. */
const POSTED_AT = Date.now() - 60_000

function post(overrides: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    authorUid: 'someone',
    createdAt: POSTED_AT,
    municipalityId: 'daet',
    municipalityLabel: 'Daet',
    barangayLabel: 'Bagasbas',
    hazardType: 'flood',
    condition: 'flooding',
    body: 'Knee-deep near the bridge.',
    visibility: 'public',
    ...overrides,
  }
}

function setFeed(overrides: Record<string, unknown> = {}) {
  mockUpdates.mockReturnValue({
    updates: [],
    loading: false,
    error: null,
    lastUpdatedAt: Date.now(),
    retry: vi.fn(),
    ...overrides,
  })
}

function renderFeed() {
  return render(
    <MemoryRouter>
      <FeedTab />
    </MemoryRouter>,
  )
}

function openComposer() {
  fireEvent.click(screen.getByRole('button', { name: 'Tell your neighbors' }))
}

function write(text: string) {
  fireEvent.change(screen.getByLabelText('Anything to add?'), { target: { value: text } })
}

const shareButton = () => screen.getByRole('button', { name: 'Share it' })

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  setHomeTown('daet')
  mockMe.mockReturnValue({ uid: 'me', needsAccount: false })
  mockHasFirebaseConfig.mockReturnValue(true)
  mockUseOnlineStatus.mockReturnValue({ isOnline: true, navigatorOnline: true })
  mockAlerts.mockReturnValue({ alerts: [], loading: false, error: null })
  mockIncidents.mockReturnValue({ incidents: [] })
  mockCreate.mockResolvedValue(undefined)
  mockReport.mockResolvedValue(undefined)
  setFeed()
})

afterEach(() => {
  setLanguage('en')
})

describe('what the office writes in the feed', () => {
  const official = (more: Record<string, unknown> = {}) =>
    post({
      ...{ id: 'o1', authorUid: 'office:daet', office: 'Daet MDRRMO', hazardType: 'other' },
      ...{ condition: 'other', barangayLabel: undefined, body: 'The center is open.', ...more },
    })
  const fromOffice = () => screen.getByRole('region', { name: 'From the office' })

  it('stands before the neighbors, without a flag or "same here"', () => {
    setFeed({ updates: [post(), official()] })
    renderFeed()
    const [first, second] = screen.getAllByRole('article')
    expect(first).toHaveTextContent('Daet MDRRMO')
    expect(first).toHaveTextContent('Official')
    expect(first).not.toHaveTextContent('Unverified')
    expect(within(first!).getAllByRole('button')).toHaveLength(1)
    expect(second).toHaveTextContent('Knee-deep near the bridge.')
  })

  it('never hides its newest words behind what it keeps at the top', () => {
    const old = Date.now() - 30 * 3_600_000
    const kept = ['a', 'b', 'c'].map((id) =>
      official({ id, createdAt: old, isPinned: true, body: `Kept ${id}.` }),
    )
    setFeed({ updates: [official({ id: 'new', body: 'Leave Zone 1 now.' }), ...kept] })
    renderFeed()
    const shown = within(fromOffice()).getAllByRole('article')
    expect(shown[0]).toHaveTextContent('Leave Zone 1 now.')
    expect(shown[1]).toHaveTextContent('Kept a.')
  })

  it('keeps a pinned post after a day, and lets the others go', () => {
    const old = Date.now() - 30 * 3_600_000
    setFeed({
      updates: [
        official({ id: 'new', body: 'Water is back.' }),
        official({ id: 'kept', createdAt: old, isPinned: true }),
        official({ id: 'gone', createdAt: old, body: 'Old news.' }),
      ],
    })
    renderFeed()
    const shown = within(fromOffice()).getAllByRole('article')
    expect(shown.map(({ textContent }) => textContent)).toEqual([
      expect.stringContaining('Water is back.'),
      expect.stringContaining('The center is open.'),
    ])
    expect(shown[1]).toHaveTextContent('Kept at the top')
  })

  it('shows the words of the province in every town, and of another town in none', () => {
    const province = { municipalityId: 'province', municipalityLabel: 'Camarines Norte' }
    setFeed({
      updates: [
        official({ ...province, office: 'Camarines Norte PDRRMO', body: 'Classes are off.' }),
        official({ id: 'labo', municipalityId: 'labo', municipalityLabel: 'Labo', body: 'Labo.' }),
      ],
    })
    renderFeed()
    expect(fromOffice()).toHaveTextContent('Classes are off.')
    expect(fromOffice()).not.toHaveTextContent('Labo.')
    // The office spoke, so the page does not say that nobody did.
    expect(screen.queryByText('No posts from Daet in 24 hours.')).not.toBeInTheDocument()
  })

  it('puts the correction on a rumour, and nobody can join it', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator) as object, { share }))
    const at = Date.now() - 2 * 3_600_000
    const verdict = { isTrue: false, words: 'The dam is fine.', office: 'Daet MDRRMO', at }
    setFeed({ updates: [post({ body: 'The dam broke!', verdict })] })
    renderFeed()
    expect(screen.getByText('NOT TRUE')).toBeInTheDocument()
    expect(screen.getByText('says Daet MDRRMO, 2h ago')).toBeInTheDocument()
    expect(screen.getByText('A neighbor wrote this. It is not true:')).toBeInTheDocument()
    expect(screen.getByText('The dam is fine.')).toBeInTheDocument()
    expect(screen.queryByText('Unverified')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Same here' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    await waitFor(() => {
      expect(share).toHaveBeenCalled()
    })
    expect((share.mock.calls[0]?.[0] as { text: string }).text).toMatch(
      /^NOT TRUE, says Daet MDRRMO \(\w+ \d+, \d+:\d\d\s[AP]M\): The dam is fine\./,
    )
    vi.unstubAllGlobals()
  })

  it('folds a long rumour, and brings a correction up when it is made', () => {
    const old = Date.now() - 23 * 3_600_000
    const verdict = { isTrue: false, words: 'No.', office: 'Daet MDRRMO', at: Date.now() - 1000 }
    const body = 'All of Daet will be under water before tonight. '.repeat(4)
    setFeed({
      updates: [post(), post({ id: 'rumour', authorUid: 'b', createdAt: old, body, verdict })],
    })
    renderFeed()
    expect(screen.getAllByRole('article')[0]).toHaveTextContent('NOT TRUE')
    fireEvent.click(screen.getByRole('button', { name: 'Show the whole post' }))
    expect(screen.queryByRole('button', { name: 'Show the whole post' })).not.toBeInTheDocument()
  })

  it('says that a post is true', () => {
    const verdict = { isTrue: true, words: '', office: 'Daet MDRRMO', at: 5 }
    setFeed({ updates: [post({ verdict })] })
    renderFeed()
    expect(screen.getByText(/^True, says Daet MDRRMO/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Same here' })).toBeInTheDocument()
  })

  it('tells somebody who was stopped who did it, why, and that reports still go', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const details = { office: 'Daet MDRRMO', why: 'untrue', until: null }
    mockCreate.mockRejectedValue(
      Object.assign(new Error('posting_stopped'), {
        ...{ code: 'functions/failed-precondition', details },
      }),
    )
    renderFeed()
    openComposer()
    fireEvent.click(screen.getByRole('button', { name: 'Flooding' }))
    write('Deep water')
    fireEvent.click(shareButton())
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Daet MDRRMO has stopped your posts here.')
    expect(alert).toHaveTextContent('Something you posted was not true.')
    expect(alert).toHaveTextContent('You can post again when the office allows it.')
    expect(within(alert).getByRole('link', { name: 'Send a report' })).toHaveAttribute(
      'href',
      '/report',
    )
    // Pressing it again would only be refused again.
    expect(screen.queryByRole('button', { name: 'Share it' })).not.toBeInTheDocument()
    expect(alert).toHaveFocus()
  })
})

describe('FeedTab', () => {
  it('opens on the town this phone watches, and says when nobody posted there', () => {
    renderFeed()
    expect(screen.getByText('No posts from Daet in 24 hours.')).toBeInTheDocument()
  })

  it('shows another town, or every town, from the tabs', () => {
    setFeed({
      updates: [
        post(),
        post({ id: 'labo', municipalityId: 'labo', municipalityLabel: 'Labo', body: 'Rain.' }),
      ],
    })
    renderFeed()
    expect(screen.queryByText('Rain.')).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by municipality' }), {
      target: { value: 'labo' },
    })
    expect(screen.getByText('Rain.')).toBeInTheDocument()
    expect(screen.queryByText('Knee-deep near the bridge.')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'All towns' }))
    expect(screen.getAllByRole('article')).toHaveLength(2)
  })

  it('fills a quiet day with what got done here and what is up in other towns', () => {
    mockIncidents.mockReturnValue({ incidents: [{ ...INCIDENT, status: 'resolved' }] })
    setFeed({
      updates: [post({ municipalityId: 'labo', municipalityLabel: 'Labo', body: 'Rain.' })],
    })
    renderFeed()
    expect(screen.getByText('No posts from Daet in 24 hours.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'This week in Daet' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'In other towns' })).toHaveTextContent('Rain.')
  })

  it('shows only posts from the last 24 hours, marked as unverified', () => {
    setFeed({
      updates: [
        post(),
        post({ id: 'old', createdAt: Date.now() - 25 * 3_600_000, body: 'Yesterday.' }),
      ],
    })
    renderFeed()
    expect(screen.getByText('Knee-deep near the bridge.')).toBeInTheDocument()
    expect(screen.queryByText('Yesterday.')).not.toBeInTheDocument()
    expect(screen.getByText(/Unverified/)).toBeInTheDocument()
  })

  it('says it is getting updates while loading', () => {
    setFeed({ loading: true, lastUpdatedAt: null })
    renderFeed()
    expect(screen.getByRole('status')).toHaveTextContent('Getting posts')
  })

  it('offers to try again when the feed fails', () => {
    const retry = vi.fn()
    setFeed({ error: new Error('no network'), lastUpdatedAt: null, retry })
    renderFeed()
    expect(screen.getByRole('alert')).toHaveTextContent("I can't get posts right now.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledOnce()
  })

  it('says when the posts may be old', () => {
    mockUseOnlineStatus.mockReturnValue({ isOnline: false, navigatorOnline: false })
    setFeed({ updates: [post()] })
    renderFeed()
    expect(screen.getByRole('status')).toHaveTextContent('This may be out of date.')
  })

  // One person cannot declare a town fine while the province says otherwise.
  it('lets nobody say "no problem" during an official emergency', () => {
    mockAlerts.mockReturnValue(EMERGENCY)
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ townId: 'daet', barangayLabel: '', condition: 'safe', body: 'All good' }),
    )
    setFeed({ updates: [post({ condition: 'safe', body: 'All good here.' })] })
    renderFeed()
    expect(screen.getByRole('heading', { name: /One neighbor's view/ })).toBeInTheDocument()
    expect(screen.getByText('All good here.')).toBeInTheDocument()
    openComposer()
    expect(screen.queryByRole('button', { name: 'No problem here' })).not.toBeInTheDocument()
    fireEvent.click(shareButton())
    expect(screen.getByRole('button', { name: 'Flooding' })).toHaveFocus()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('offers no "no problem" beside a town that has an emergency', () => {
    mockAlerts.mockReturnValue(EMERGENCY)
    setHomeTown('labo')
    renderFeed()
    openComposer()
    expect(screen.getByRole('button', { name: 'Flooding' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'No problem here' })).not.toBeInTheDocument()
  })

  it('names the official alert next door, above the posts', () => {
    mockAlerts.mockReturnValue(EMERGENCY)
    setHomeTown('labo')
    renderFeed()
    expect(screen.getByRole('link', { name: /^Official alert in Daet/ })).toHaveAttribute(
      'href',
      '/alerts',
    )
    expect(screen.queryByRole('heading', { name: 'Labo today' })).not.toBeInTheDocument()
  })

  it('fills a calm day with the town and its question, never beside trouble', () => {
    const { unmount } = renderFeed()
    expect(screen.getByRole('heading', { name: 'Daet today' })).toBeInTheDocument()
    expect(screen.getByText('The first Rizal monument')).toBeInTheDocument()
    unmount()

    mockIncidents.mockReturnValue({ incidents: [INCIDENT] })
    renderFeed()
    expect(screen.queryByRole('heading', { name: 'Daet today' })).not.toBeInTheDocument()
  })

  it('never lets Bantay play while an official emergency covers the town', () => {
    const { container, unmount } = renderFeed()
    expect(container.querySelector('header')).toHaveAttribute('data-calm', 'true')
    unmount()

    mockAlerts.mockReturnValue(EMERGENCY)
    const emergency = renderFeed()
    expect(emergency.container.querySelector('header')).toHaveAttribute('data-calm', 'false')
  })

  it('sends only the flagged post to the moderators', async () => {
    setFeed({ updates: [post(), post({ id: 'u2', authorUid: 'another', body: 'Flooding' })] })
    renderFeed()
    fireEvent.click(screen.getByRole('button', { name: /^More about this post/ }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Flag this post: Flooding, Bagasbas, Daet' }),
    )
    // The office has to know why, and looks at somebody's home or number first.
    expect(mockReport).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: "It shows somebody's name, number or home" }),
    )
    await waitFor(() => {
      expect(mockReport).toHaveBeenCalledWith('u1', 'private')
    })
    // Nobody else is flagged for agreeing with it.
    expect(mockReport).toHaveBeenCalledOnce()
    // It stops shouting at whoever flagged it, and nobody flags the same post twice.
    expect(await screen.findByText('You flagged this. Staff will look at it.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    fireEvent.click(
      screen.getByRole('button', { name: /^More about this post: Flooding, Bagasbas/ }),
    )
    expect(screen.getByRole('button', { name: 'You flagged this' })).toBeDisabled()
  })

  it('remembers what this phone flagged', () => {
    localStorage.setItem('bantayog_flagged_posts', JSON.stringify(['u1']))
    setFeed({ updates: [post({ body: 'Call him at 0917' })] })
    renderFeed()
    expect(screen.queryByText('Call him at 0917')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    expect(screen.getByText('Call him at 0917')).toBeVisible()
  })

  it('says at the post that a flag was not sent, and tries again without asking why', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockReport.mockRejectedValueOnce(new Error('offline'))
    setFeed({ updates: [post()] })
    renderFeed()
    fireEvent.click(screen.getByRole('button', { name: /^More about this post/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Flag this post/ }))
    fireEvent.click(screen.getByRole('button', { name: 'It is not true' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your flag was not sent.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('You flagged this. Staff will look at it.')).toBeVisible()
    expect(mockReport).toHaveBeenLastCalledWith('u1', 'untrue')
  })
})

describe('Posts people can act on', () => {
  it('counts neighbors who report the same, not posts, without lending them words', () => {
    setFeed({
      updates: [
        post(),
        post({ id: 'u2', authorUid: 'someone', body: 'Still rising.' }),
        post({ id: 'u3', authorUid: 'another', barangayLabel: 'Lag-on', body: 'Flooding' }),
      ],
    })
    renderFeed()
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(screen.getAllByText('2 neighbors report Flooding')).toHaveLength(1)
    expect(screen.getByText('Bagasbas, Lag-on')).toBeInTheDocument()
  })

  it('sends a post that needs help to the rescue report', () => {
    setFeed({ updates: [post({ condition: 'needs_help', body: 'We need a boat.' })] })
    renderFeed()
    expect(screen.getByRole('link', { name: 'Ask for help' })).toHaveAttribute('href', '/report')
    expect(screen.queryByRole('button', { name: 'Same here' })).not.toBeInTheDocument()
  })

  it('shows reports staff have checked as cards that open the map', () => {
    mockIncidents.mockReturnValue({ incidents: [{ ...INCIDENT, barangayId: 'unknown' }] })
    renderFeed()
    expect(screen.getByRole('link', { name: /^Flood in Daet, 5m ago/ })).toHaveAttribute(
      'href',
      '/map?municipality=Daet&pin=inc-1',
    )
  })

  it('leaves finished work out of the checked reports', () => {
    mockIncidents.mockReturnValue({ incidents: [{ ...INCIDENT, status: 'resolved' }] })
    setFeed({ updates: [post()] })
    renderFeed()
    expect(screen.queryByRole('heading', { name: 'Checked by staff' })).not.toBeInTheDocument()
  })

  it('opens the map only on a checked report of the same thing in the same barangay', () => {
    mockIncidents.mockReturnValue({ incidents: [INCIDENT] })
    setFeed({ updates: [post(), post({ id: 'u2', barangayLabel: 'Lag-on', body: 'Rising.' })] })
    renderFeed()
    const links = screen.getAllByRole('link', { name: 'Map' })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', '/map?municipality=Daet&pin=inc-1')
  })
})

describe('Same here', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setFeed({ updates: [post()] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const agree = () => fireEvent.click(screen.getByRole('button', { name: 'Same here' }))
  const wait = () => act(() => vi.advanceTimersByTimeAsync(5000))

  it('is one tap: it waits a moment, then posts once', async () => {
    const { unmount } = renderFeed()
    agree()
    expect(screen.getByRole('status')).toHaveTextContent('Telling your neighbors: Flooding')
    expect(mockCreate).not.toHaveBeenCalled()

    await wait()
    expect(mockCreate).toHaveBeenCalledExactlyOnceWith({
      municipalityId: 'daet',
      municipalityLabel: 'Daet',
      hazardType: 'flood',
      condition: 'flooding',
      body: 'Flooding',
    })
    expect(screen.getByText('You too')).toBeInTheDocument()
    unmount()
    expect(mockCreate).toHaveBeenCalledOnce()
  })

  it('takes a wrong tap back', async () => {
    const { unmount } = renderFeed()
    agree()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('button', { name: 'Same here' })).toBeInTheDocument()
    await wait()
    unmount()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('still sends when the person moves on to another screen', () => {
    const { unmount } = renderFeed()
    agree()
    unmount()
    expect(mockCreate).toHaveBeenCalledOnce()
  })

  it('offers it again when it did not go through', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockCreate.mockRejectedValue(new Error('rate limited'))
    renderFeed()
    agree()
    await wait()
    expect(screen.getByRole('button', { name: 'Same here' })).toBeInTheDocument()
    expect(consoleError).toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it('is only for neighbors: not for a post from another town', () => {
    setHomeTown('labo')
    renderFeed()
    fireEvent.click(screen.getByRole('button', { name: 'All towns' }))
    expect(screen.getByRole('article')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Same here' })).not.toBeInTheDocument()
  })

  it('lets nobody pile onto "no problem" while staff have an active report', () => {
    setFeed({ updates: [post({ condition: 'safe', body: 'All good here.' })] })
    const { unmount } = renderFeed()
    expect(screen.getByRole('button', { name: 'Same here' })).toBeInTheDocument()
    unmount()

    mockIncidents.mockReturnValue({ incidents: [INCIDENT] })
    renderFeed()
    expect(screen.queryByRole('button', { name: 'Same here' })).not.toBeInTheDocument()
  })

  it('remembers what I already said, and does not ask me to agree with myself', () => {
    setFeed({
      updates: [post(), post({ id: 'mine', authorUid: 'me', body: 'Flooding' })],
    })
    const { unmount } = renderFeed()
    expect(screen.getByText('You too')).toBeInTheDocument()
    unmount()

    setFeed({ updates: [post({ authorUid: 'me' })] })
    renderFeed()
    expect(screen.queryByText('You too')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Same here' })).not.toBeInTheDocument()
  })

  it.each([
    [
      'there is no signal',
      () => mockUseOnlineStatus.mockReturnValue({ isOnline: false, navigatorOnline: false }),
    ],
  ])('opens the form instead when %s', async (_why, arrange) => {
    arrange()
    renderFeed()
    fireEvent.click(screen.getByRole('button', { name: 'All towns' }))
    agree()
    expect(screen.getByLabelText('Anything to add?')).toBeInTheDocument()
    await wait()
    expect(mockCreate).not.toHaveBeenCalled()
  })
})

// The server refuses posts and flags from phones without an account.
describe('Without an account', () => {
  beforeEach(() => {
    mockMe.mockReturnValue({ uid: 'me', needsAccount: true })
    setFeed({ updates: [post()] })
  })

  it('says so at the post, offers a report instead, and keeps what was tapped', () => {
    renderFeed()
    fireEvent.click(screen.getByRole('button', { name: 'Same here' }))
    expect(
      screen.getByRole('dialog', { name: 'Add yourself with a free account' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Send a report, no account needed' })).toHaveAttribute(
      'href',
      '/report?type=flood',
    )
    expect(screen.getByRole('link', { name: 'Create account' })).toHaveAttribute(
      'href',
      '/register',
    )
    fireEvent.click(screen.getByRole('link', { name: 'Create account' }))
    expect(localStorage.getItem(DRAFT_KEY)).toContain('flooding')
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('says so before anyone types a post', () => {
    renderFeed()
    openComposer()
    fireEvent.click(screen.getByRole('button', { name: 'Heavy rain' }))
    expect(screen.getByText('You need a free account to post here.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share it' })).not.toBeInTheDocument()
    // Rain is not work for staff.
    expect(screen.queryByRole('link', { name: /^Send a report/ })).not.toBeInTheDocument()
  })

  it('still shows someone who needs help the way to a rescue report', () => {
    renderFeed()
    openComposer()
    fireEvent.click(screen.getByRole('button', { name: 'Needs help' }))
    expect(screen.getByRole('link', { name: 'Ask for help' })).toHaveAttribute('href', '/report')
    expect(screen.queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument()
  })

  it('says why a post cannot be flagged', () => {
    renderFeed()
    fireEvent.click(screen.getByRole('button', { name: /^More about this post/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Flag this post/ }))
    expect(
      screen.getByRole('dialog', { name: 'You need a free account to flag a post.' }),
    ).toBeInTheDocument()
    expect(mockReport).not.toHaveBeenCalled()
  })
})

describe('Sharing an update', () => {
  it('stays closed until the person wants to share, then asks one thing at a time', () => {
    setFeed({ updates: [post()] })
    renderFeed()
    expect(screen.queryByRole('group', { name: 'What is it like there?' })).not.toBeInTheDocument()

    openComposer()
    expect(screen.getByRole('group', { name: 'What is it like there?' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Anything to add?')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Flooding' }))
    expect(shareButton()).toHaveAttribute('aria-disabled', 'false')
    expect(screen.getByText(/Everyone can read this/)).toBeInTheDocument()
  })

  it('asks right away when nobody has posted, and stays open when a neighbor does', () => {
    const view = renderFeed()
    fireEvent.click(screen.getByRole('button', { name: 'Flooding' }))
    write('Water is')
    setFeed({ updates: [post()] })
    view.rerender(
      <MemoryRouter>
        <FeedTab />
      </MemoryRouter>,
    )
    expect(screen.getByText('Knee-deep near the bridge.')).toBeInTheDocument()
    expect(screen.getByLabelText('Anything to add?')).toHaveValue('Water is')
  })

  it('posts what was tapped and written, with the hazard worked out from the picture', async () => {
    renderFeed()
    openComposer()
    fireEvent.click(screen.getByRole('button', { name: 'Blocked road' }))
    fireEvent.change(screen.getByLabelText('Barangay (optional)'), {
      target: { value: ' Bagasbas ' },
    })
    write('  A tree fell across the road.  ')
    fireEvent.click(shareButton())

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith({
        municipalityId: 'daet',
        municipalityLabel: 'Daet',
        barangayLabel: 'Bagasbas',
        hazardType: 'road_blocked',
        condition: 'blocked_road',
        body: 'A tree fell across the road.',
      })
    })
    expect(await screen.findByText('Shared. Your neighbors can see it now.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Anything to add?')).not.toBeInTheDocument()
  })

  it('sends someone who needs help to the rescue report, not to the feed', () => {
    renderFeed()
    openComposer()
    fireEvent.click(screen.getByRole('button', { name: 'Needs help' }))
    expect(screen.getByRole('alert')).toHaveTextContent('No responder is sent from here.')
    expect(screen.getByRole('link', { name: 'Ask for help' })).toHaveAttribute('href', '/report')
  })

  it('keeps what was typed while offline', () => {
    mockUseOnlineStatus.mockReturnValue({ isOnline: false, navigatorOnline: false })
    const { unmount } = renderFeed()
    openComposer()
    fireEvent.click(screen.getByRole('button', { name: 'Flooding' }))
    write('Water is rising.')
    expect(shareButton()).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText(/Reconnect to post/)).toBeInTheDocument()
    unmount()

    renderFeed()
    openComposer()
    expect(screen.getByLabelText('Anything to add?')).toHaveValue('Water is rising.')
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument()
  })

  it('keeps the text and says so when posting fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockCreate.mockRejectedValue(new Error('denied'))
    renderFeed()
    openComposer()
    fireEvent.click(screen.getByRole('button', { name: 'Flooding' }))
    write('Water is rising.')
    fireEvent.click(shareButton())
    expect(await screen.findByText('That did not go through. Try again.')).toBeInTheDocument()
    expect(screen.getByLabelText('Anything to add?')).toHaveValue('Water is rising.')
    consoleError.mockRestore()
  })

  it('keeps an unfinished post in its own town, but starts a new one in the town on screen', () => {
    const start = (draft: Record<string, string>) => {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
      const { unmount } = renderFeed()
      openComposer()
      fireEvent.click(screen.getByRole('button', { name: 'Flooding' }))
      const town = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Town' }).value
      unmount()
      return town
    }
    const labo = { townId: 'labo', barangayLabel: 'Fundado', condition: '', body: '' }
    expect(start({ ...labo, body: 'Roads clear' })).toBe('labo')
    expect(start(labo)).toBe('daet')
  })

  it('ignores a damaged draft', () => {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ townId: 'atlantis', barangayLabel: '', condition: 'lava', body: 'x' }),
    )
    renderFeed()
    openComposer()
    fireEvent.click(screen.getByRole('button', { name: 'Flooding' }))
    expect(screen.getByLabelText('Anything to add?')).toHaveValue('')
  })
})

describe('FeedTab in Filipino', () => {
  beforeEach(() => {
    setLanguage('fil')
  })

  it('reads the feed and the composer in Filipino', () => {
    setFeed({ updates: [post()] })
    const { container } = renderFeed()
    expect(container.querySelector('[lang="fil"]')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Baha, Bagasbas, Daet' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Balitaan ang kapitbahay' }))
    expect(screen.getByRole('group', { name: 'Kumusta diyan?' })).toBeInTheDocument()
  })
})
