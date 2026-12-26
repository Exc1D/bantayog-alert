import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const {
  mockUpdates,
  mockIncidents,
  mockAlerts,
  mockCreate,
  mockReport,
  mockHasFirebaseConfig,
  mockUseOnlineStatus,
} = vi.hoisted(() => ({
  mockUpdates: vi.fn(),
  mockIncidents: vi.fn(),
  mockAlerts: vi.fn(),
  mockCreate: vi.fn(),
  mockReport: vi.fn(),
  mockHasFirebaseConfig: vi.fn(),
  mockUseOnlineStatus: vi.fn(),
}))

vi.mock('../hooks/useSituationUpdates.js', () => ({
  useSituationUpdates: (filters: unknown) => mockUpdates(filters) as unknown,
}))
vi.mock('../hooks/usePublicIncidents.js', () => ({
  usePublicIncidents: (...args: unknown[]) => mockIncidents(...args) as unknown,
}))
vi.mock('../hooks/useAlerts.js', () => ({ useAlerts: () => mockAlerts() as unknown }))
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
      affectedMunicipalityIds: ['daet'],
    },
  ],
  loading: false,
  error: null,
}

function post(overrides: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    authorUid: 'someone',
    createdAt: Date.now() - 60_000,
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

/** On an empty feed the form is already open. */
function openComposer() {
  const open = screen.queryByRole('button', { name: 'Tell your neighbors' })
  if (open) fireEvent.click(open)
}

function write(text: string) {
  fireEvent.change(screen.getByLabelText('Anything to add?'), { target: { value: text } })
}

const shareButton = () => screen.getByRole('button', { name: 'Share it' })

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  setHomeTown('daet')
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

describe('FeedTab', () => {
  it('opens on the town this phone watches, and says when nobody posted there', () => {
    renderFeed()
    expect(mockUpdates).toHaveBeenLastCalledWith({ municipality: 'Daet' })
    expect(screen.getByText('No posts from Daet in 24 hours.')).toBeInTheDocument()
  })

  it('shows another town, or every town, from the tabs', () => {
    renderFeed()
    const town = screen.getByRole('combobox', { name: 'Filter by municipality' })
    fireEvent.change(town, { target: { value: 'labo' } })
    expect(mockUpdates).toHaveBeenLastCalledWith({ municipality: 'Labo' })
    fireEvent.click(screen.getByRole('button', { name: 'All towns' }))
    expect(mockUpdates).toHaveBeenLastCalledWith({ municipality: '' })
    expect(screen.getByText(/No posts from Camarines Norte/)).toBeInTheDocument()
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
    expect(screen.getByText('1 neighbor says: Flooding.')).toBeInTheDocument()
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

  it('never lets Bantay play while an official emergency covers the town', () => {
    const { container, unmount } = renderFeed()
    expect(container.querySelector('header')).toHaveAttribute('data-calm', 'true')
    unmount()

    mockAlerts.mockReturnValue(EMERGENCY)
    const emergency = renderFeed()
    expect(emergency.container.querySelector('header')).toHaveAttribute('data-calm', 'false')
  })

  it('sends a post to the moderators', async () => {
    setFeed({ updates: [post()] })
    renderFeed()
    fireEvent.click(screen.getByRole('button', { name: /^More about this post/ }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Flag this post: Flooding, Bagasbas, Daet' }),
    )
    await waitFor(() => {
      expect(mockReport).toHaveBeenCalledWith('u1', 'Needs review')
    })
    expect(await screen.findByText('Flagged. Staff will look at it.')).toBeInTheDocument()
  })
})

describe('Posts people can act on', () => {
  it('counts neighbors who say the same, not posts, and lets one more join in one tap', async () => {
    setFeed({
      updates: [
        post(),
        post({ id: 'u2', authorUid: 'someone', body: 'Still rising.' }),
        post({ id: 'u3', authorUid: 'another', body: 'Flooding' }),
      ],
    })
    renderFeed()
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(screen.getAllByText('2 neighbors say this')).toHaveLength(1)

    fireEvent.click(screen.getAllByRole('button', { name: 'Same here' })[0]!)
    expect(screen.getByRole('button', { name: 'Flooding', pressed: true })).toBeInTheDocument()
    fireEvent.click(shareButton())
    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ condition: 'flooding', body: 'Flooding' }),
      )
    })
  })

  it('sends a post that needs help to the rescue report', () => {
    setFeed({ updates: [post({ condition: 'needs_help', body: 'We need a boat.' })] })
    renderFeed()
    expect(screen.getByRole('link', { name: 'Ask for help' })).toHaveAttribute('href', '/report')
    expect(screen.queryByRole('button', { name: 'Same here' })).not.toBeInTheDocument()
  })

  it('shows reports staff have checked as cards that open the map', () => {
    mockIncidents.mockReturnValue({
      incidents: [
        {
          id: 'inc-1',
          reportType: 'flood',
          severity: 'high',
          status: 'verified',
          barangayId: 'unknown',
          municipalityLabel: 'Daet',
          publicLocation: { lat: 14.1, lng: 122.9 },
          submittedAt: Date.now() - 5 * 60_000,
        },
      ],
    })
    renderFeed()
    expect(screen.getByRole('link', { name: /^Flood in Daet, 5m ago/ })).toHaveAttribute(
      'href',
      '/map?municipality=Daet&pin=inc-1',
    )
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
    expect(screen.getByRole('button', { name: 'Flooding' })).toHaveAttribute('aria-pressed', 'true')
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
    expect(screen.getByText('1 kapitbahay ang nagsabi: Baha.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Balitaan ang kapitbahay' }))
    expect(screen.getByRole('group', { name: 'Kumusta diyan?' })).toBeInTheDocument()
  })
})
