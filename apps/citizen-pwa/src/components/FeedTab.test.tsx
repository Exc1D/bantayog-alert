import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FeedTab } from './FeedTab'
import { setLanguage } from '../hooks/useLanguage.js'

const {
  mockUseSituationUpdates,
  mockCreateSituationUpdate,
  mockReportSituationUpdate,
  mockHasFirebaseConfig,
  mockUseOnlineStatus,
} = vi.hoisted(() => ({
  mockUseSituationUpdates: vi.fn(),
  mockCreateSituationUpdate: vi.fn().mockResolvedValue(undefined),
  mockReportSituationUpdate: vi.fn().mockResolvedValue(undefined),
  mockHasFirebaseConfig: vi.fn().mockReturnValue(true),
  mockUseOnlineStatus: vi.fn().mockReturnValue({ isOnline: true, navigatorOnline: true }),
}))

vi.mock('../hooks/useSituationUpdates.js', () => ({
  useSituationUpdates: (...args: unknown[]) => {
    const result = mockUseSituationUpdates(...args)
    return result as { updates: unknown[]; loading: boolean; error: Error | null }
  },
}))

vi.mock('../services/situation-updates.js', () => ({
  createSituationUpdate: (...args: unknown[]) => mockCreateSituationUpdate(...args),
  reportSituationUpdate: (...args: unknown[]) => mockReportSituationUpdate(...args),
}))

vi.mock('../services/firebase.js', () => ({
  hasFirebaseConfig: () => mockHasFirebaseConfig(),
}))

vi.mock('../hooks/useOnlineStatus.js', () => ({
  useOnlineStatus: () => mockUseOnlineStatus(),
}))

function renderFeedTab() {
  return render(
    <MemoryRouter>
      <FeedTab />
    </MemoryRouter>,
  )
}

describe('FeedTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    mockHasFirebaseConfig.mockReturnValue(true)
    mockUseOnlineStatus.mockReturnValue({ isOnline: true, navigatorOnline: true })
    mockCreateSituationUpdate.mockResolvedValue(undefined)
    mockReportSituationUpdate.mockResolvedValue(undefined)
    mockUseSituationUpdates.mockReturnValue({
      updates: [],
      loading: false,
      error: null,
      lastUpdatedAt: null,
      retry: vi.fn(),
    })
  })

  it('renders without crashing', () => {
    const { container } = renderFeedTab()
    expect(container).toBeInTheDocument()
  })

  it('shows empty state when no situation updates', () => {
    renderFeedTab()
    expect(screen.getByText('No situation updates')).toBeInTheDocument()
  })

  it('only shows verified public report-style feed updates from the last 24 hours', () => {
    const now = Date.now()
    mockUseSituationUpdates.mockReturnValue({
      updates: [
        {
          id: 'fresh',
          authorUid: 'system',
          createdAt: now - 23 * 60 * 60 * 1000,
          municipalityId: 'daet',
          municipalityLabel: 'Daet',
          hazardType: 'flood',
          condition: 'needs_help',
          body: 'Fresh verified report visible to neighbors.',
          visibility: 'public',
        },
        {
          id: 'old',
          authorUid: 'system',
          createdAt: now - 25 * 60 * 60 * 1000,
          municipalityId: 'daet',
          municipalityLabel: 'Daet',
          hazardType: 'fire',
          condition: 'needs_help',
          body: 'Old verified report should age out.',
          visibility: 'public',
        },
      ],
      loading: false,
      error: null,
      lastUpdatedAt: now,
      retry: vi.fn(),
    })

    renderFeedTab()

    expect(screen.getByText('Fresh verified report visible to neighbors.')).toBeInTheDocument()
    expect(screen.queryByText('Old verified report should age out.')).not.toBeInTheDocument()
  })

  it('renders filter chips without border', () => {
    renderFeedTab()
    const chips = screen.getAllByRole('button')
    const filterChips = chips.filter((chip) => chip.getAttribute('aria-pressed') !== null)
    expect(filterChips.length).toBeGreaterThan(0)
    for (const chip of filterChips) {
      expect(chip.classList.contains('border-none')).toBe(true)
    }
  })

  it('keeps even the shortest filter chip ("All") 44px wide', () => {
    renderFeedTab()
    expect(screen.getByRole('button', { name: 'All', pressed: true })).toHaveClass('min-w-11')
  })

  it('uses the selected municipality as the composer default', () => {
    renderFeedTab()
    fireEvent.click(screen.getByRole('button', { name: 'Labo' }))
    fireEvent.click(screen.getByRole('button', { name: /What's happening\? Share an update/i }))
    expect(screen.getByLabelText('Municipality')).toHaveValue('Labo')
  })

  it('keeps the composer compact until the user chooses to share', () => {
    renderFeedTab()
    expect(
      screen.getByRole('button', { name: /What's happening\? Share an update/i }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Municipality')).not.toBeInTheDocument()
  })

  it('opens the composer with neutral incident defaults', () => {
    renderFeedTab()
    fireEvent.click(screen.getByRole('button', { name: /What's happening\? Share an update/i }))
    expect(screen.getByLabelText('Municipality')).toHaveValue('')
    expect(screen.getByLabelText('Situation type')).toHaveValue('')
    expect(screen.getByLabelText('Current condition')).toHaveValue('')
    expect(screen.getByText(/Community only — not for emergencies/i)).toBeInTheDocument()
  })

  it('explains public sharing, moderation, and missing fields before posting', () => {
    renderFeedTab()
    fireEvent.click(screen.getByRole('button', { name: /What's happening\? Share an update/i }))
    expect(screen.getByText(/Public — no personal info/i)).toBeInTheDocument()
    expect(
      screen.getByText(
        /to post, add municipality, situation type, condition, and a 3\+ character update/i,
      ),
    ).toBeInTheDocument()
  })

  it('preserves composer input and blocks posting while offline', () => {
    mockUseOnlineStatus.mockReturnValue({ isOnline: false, navigatorOnline: false })
    renderFeedTab()
    fireEvent.click(screen.getByRole('button', { name: /What's happening\? Share an update/i }))
    fireEvent.change(screen.getByLabelText('Municipality'), { target: { value: 'Labo' } })
    fireEvent.change(screen.getByLabelText('Situation type'), { target: { value: 'flood' } })
    fireEvent.change(screen.getByLabelText('Current condition'), {
      target: { value: 'flooding' },
    })
    fireEvent.change(screen.getByLabelText('Share situation update'), {
      target: { value: 'Water is rising near the bridge.' },
    })

    expect(screen.getByText(/reconnect to post/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Post update' })).toBeDisabled()
    expect(screen.getByLabelText('Share situation update')).toHaveValue(
      'Water is rising near the bridge.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: /What's happening\? Share an update/i }))
    expect(screen.getByLabelText('Share situation update')).toHaveValue(
      'Water is rising near the bridge.',
    )
    expect(screen.getByText(/saved on this phone until posted/i)).toBeInTheDocument()
  })

  it('explains when a selected municipality has no posts yet', () => {
    renderFeedTab()
    fireEvent.click(screen.getByRole('button', { name: 'Labo' }))
    expect(screen.getByText(/no posts for Labo yet/i)).toBeInTheDocument()
  })

  it('ignores unsupported values from a stored composer draft', () => {
    localStorage.setItem(
      'bantayog_situation_update_draft',
      JSON.stringify({
        municipalityLabel: 'Labo',
        barangayLabel: '',
        hazardType: 'not-real',
        condition: 'flooding',
        body: 'This stale draft must not hydrate.',
      }),
    )
    renderFeedTab()
    fireEvent.click(screen.getByRole('button', { name: /What's happening\? Share an update/i }))

    expect(screen.getByLabelText('Municipality')).toHaveValue('')
    expect(screen.getByLabelText('Share situation update')).toHaveValue('')
  })

  it('shows loading skeletons when loading=true', () => {
    mockUseSituationUpdates.mockReturnValue({
      updates: [],
      loading: true,
      error: null,
      lastUpdatedAt: null,
      retry: vi.fn(),
    })
    renderFeedTab()
    expect(screen.getByText('Situation Feed')).toBeInTheDocument()
    expect(screen.getByText('Loading situation updates')).toBeInTheDocument()
    expect(screen.queryByText('No situation updates')).not.toBeInTheDocument()
  })

  it('shows error state when error is set', () => {
    const retry = vi.fn()
    mockUseSituationUpdates.mockReturnValue({
      updates: [],
      loading: false,
      error: new Error('Server error'),
      lastUpdatedAt: null,
      retry,
    })
    renderFeedTab()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.getByText('Could not load situation updates')).toBeInTheDocument()
    expect(retry).toHaveBeenCalledOnce()
  })

  it('shows when the feed last refreshed', () => {
    vi.spyOn(Date, 'now').mockReturnValue(60_000)
    mockUseSituationUpdates.mockReturnValue({
      updates: [],
      loading: false,
      error: null,
      lastUpdatedAt: 60_000,
      retry: vi.fn(),
    })
    renderFeedTab()
    expect(screen.getByText('Updated just now')).toBeInTheDocument()
    vi.mocked(Date.now).mockRestore()
  })

  it('ages the feed freshness label while the tab stays open', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(60_000)
      mockUseSituationUpdates.mockReturnValue({
        updates: [],
        loading: false,
        error: null,
        lastUpdatedAt: 60_000,
        retry: vi.fn(),
      })
      renderFeedTab()
      expect(screen.getByText('Updated just now')).toBeInTheDocument()

      act(() => {
        vi.advanceTimersByTime(60_000)
      })

      expect(screen.getByText('Updated 1m ago')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('renders situation cards when data is present', () => {
    mockUseSituationUpdates.mockReturnValue({
      updates: [
        {
          id: 'sit-1',
          authorUid: 'citizen-1',
          createdAt: Date.now(),
          municipalityLabel: 'Daet',
          barangayLabel: 'San Jose',
          hazardType: 'typhoon',
          condition: 'heavy_rain',
          body: 'Strong rain and ankle-deep water near the market.',
          visibility: 'public',
          reportedCount: 0,
        },
      ],
      loading: false,
      error: null,
    })
    renderFeedTab()
    expect(screen.getByText('Typhoon update in San Jose, Daet')).toBeInTheDocument()
    expect(
      screen.getByText('Strong rain and ankle-deep water near the market.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Heavy rain')).toBeInTheDocument()
  })

  it('shows community pulse metrics from visible updates', () => {
    mockUseSituationUpdates.mockReturnValue({
      updates: [
        {
          id: 'sit-1',
          authorUid: 'citizen-1',
          createdAt: Date.now(),
          municipalityLabel: 'Daet',
          barangayLabel: 'San Jose',
          hazardType: 'typhoon',
          condition: 'needs_help',
          body: 'Need updates from the river side.',
          visibility: 'public',
          reportedCount: 0,
        },
        {
          id: 'sit-2',
          authorUid: 'citizen-2',
          createdAt: Date.now(),
          municipalityLabel: 'Labo',
          barangayLabel: 'Talobatib',
          hazardType: 'flood',
          condition: 'flooding',
          body: 'Water is rising but the main road is passable.',
          visibility: 'public',
          reportedCount: 0,
        },
      ],
      loading: false,
      error: null,
    })
    renderFeedTab()
    expect(screen.getByText('Community Pulse')).toBeInTheDocument()
    expect(screen.getByText('2 updates')).toBeInTheDocument()
    expect(screen.getByText('1 needs help')).toBeInTheDocument()
    expect(screen.getByText('2 areas')).toBeInTheDocument()
  })

  it('renders Facebook-style accessible feed posts without highlights strip', () => {
    mockUseSituationUpdates.mockReturnValue({
      updates: [
        {
          id: 'sit-1',
          authorUid: 'citizen-1',
          createdAt: Date.now(),
          municipalityLabel: 'Daet',
          barangayLabel: 'San Jose',
          hazardType: 'flood',
          condition: 'flooding',
          body: 'Flood water is past the sidewalk near the market.',
          visibility: 'public',
          reportedCount: 0,
        },
      ],
      loading: false,
      error: null,
    })
    renderFeedTab()
    expect(screen.getByRole('feed', { name: 'Community situation feed' })).toBeInTheDocument()
    expect(
      screen.getByRole('article', { name: /Flood update in San Jose, Daet/i }),
    ).toBeInTheDocument()
    expect(screen.getByText('Citizen update')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /report post/i })).toBeInTheDocument()
    expect(screen.queryByText(/highlights/i)).not.toBeInTheDocument()
  })

  it('submits a community situation update from the composer', async () => {
    renderFeedTab()
    fireEvent.click(screen.getByRole('button', { name: /What's happening\? Share an update/i }))
    fireEvent.change(screen.getByLabelText('Municipality'), { target: { value: 'Labo' } })
    fireEvent.change(screen.getByLabelText('Barangay (optional)'), {
      target: { value: 'Talobatib' },
    })
    fireEvent.change(screen.getByLabelText('Situation type'), {
      target: { value: 'flood' },
    })
    fireEvent.change(screen.getByLabelText('Current condition'), {
      target: { value: 'flooding' },
    })
    fireEvent.change(screen.getByLabelText('Share situation update'), {
      target: { value: '  Waist-deep flood near the bridge.  ' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Post update' }))

    await waitFor(() => {
      expect(mockCreateSituationUpdate).toHaveBeenCalledWith({
        municipalityId: 'labo',
        municipalityLabel: 'Labo',
        barangayLabel: 'Talobatib',
        hazardType: 'flood',
        condition: 'flooding',
        body: 'Waist-deep flood near the bridge.',
      })
    })
    expect(screen.getByText('Update posted')).toBeInTheDocument()
  })

  it('reports a post for moderation', async () => {
    mockUseSituationUpdates.mockReturnValue({
      updates: [
        {
          id: 'sit-1',
          authorUid: 'citizen-1',
          createdAt: Date.now(),
          municipalityLabel: 'Daet',
          barangayLabel: 'San Jose',
          hazardType: 'typhoon',
          condition: 'heavy_rain',
          body: 'Strong rain and ankle-deep water near the market.',
          visibility: 'public',
          reportedCount: 0,
        },
      ],
      loading: false,
      error: null,
    })
    renderFeedTab()
    const post = screen.getByRole('article', { name: /Typhoon update in San Jose, Daet/i })
    fireEvent.click(within(post).getByRole('button', { name: /report post/i }))

    await waitFor(() => {
      expect(mockReportSituationUpdate).toHaveBeenCalledWith('sit-1', 'Needs review')
    })
  })
})

describe('FeedTab in Filipino', () => {
  const sample = {
    id: 'sit-1',
    authorUid: 'citizen-1',
    createdAt: Date.now(),
    municipalityLabel: 'Daet',
    barangayLabel: 'San Jose',
    hazardType: 'typhoon',
    condition: 'heavy_rain',
    body: 'Strong rain and ankle-deep water near the market.',
    visibility: 'public',
    reportedCount: 0,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    mockHasFirebaseConfig.mockReturnValue(true)
    mockUseOnlineStatus.mockReturnValue({ isOnline: true, navigatorOnline: true })
    mockReportSituationUpdate.mockResolvedValue(undefined)
    setLanguage('fil')
  })

  afterEach(() => {
    setLanguage('en')
  })

  it('shows the feed, pulse and cards in Filipino', async () => {
    mockUseSituationUpdates.mockReturnValue({
      updates: [sample],
      loading: false,
      error: null,
      lastUpdatedAt: Date.now(),
      retry: vi.fn(),
    })
    const { container } = renderFeedTab()

    expect(container.querySelector('[lang="fil"]')).not.toBeNull()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Mga Update sa Sitwasyon' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lahat', pressed: true })).toBeInTheDocument()
    expect(screen.getByText('Na-update ngayon lang')).toBeInTheDocument()
    expect(screen.getByText('Pulso ng Komunidad')).toBeInTheDocument()
    expect(screen.getByText('0 humihingi ng tulong')).toBeInTheDocument()
    expect(screen.getByText('1 lugar')).toBeInTheDocument()
    const feed = screen.getByRole('feed', { name: 'Feed ng sitwasyon sa komunidad' })
    const card = within(feed).getByRole('article', { name: 'Bagyo: update mula sa San Jose, Daet' })
    expect(within(card).getByText('Update ng mamamayan')).toBeInTheDocument()
    expect(within(card).getByText('Malakas na ulan')).toBeInTheDocument()
    expect(within(card).getByText('Hindi pa beripikado')).toBeInTheDocument()

    fireEvent.click(
      within(card).getByRole('button', {
        name: 'I-report ang post: Bagyo: update mula sa San Jose, Daet',
      }),
    )
    // The reason goes to moderators, so it stays in English.
    await waitFor(() => {
      expect(mockReportSituationUpdate).toHaveBeenCalledWith('sit-1', 'Needs review')
    })
    expect(await screen.findByText('Naiulat ang post para suriin')).toBeInTheDocument()
  })

  it('guides the composer in Filipino', () => {
    mockUseSituationUpdates.mockReturnValue({
      updates: [],
      loading: false,
      error: null,
      lastUpdatedAt: null,
      retry: vi.fn(),
    })
    renderFeedTab()

    expect(screen.getByText('Wala pang update')).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: /Ano ang nangyayari\? Magbahagi ng update/ }),
    )
    expect(screen.getByText(/Para sa komunidad lang/)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Uri ng sitwasyon' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Bagyo' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Kailangan ng tulong' })).toBeInTheDocument()
    expect(
      screen.getByText(
        'Para mag-post, idagdag ang munisipyo, uri ng sitwasyon, kalagayan, at update na may 3+ titik.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'I-post ang update' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Isara' })).toBeInTheDocument()
  })

  it('reports a failed load in Filipino without the English gloss', () => {
    mockUseSituationUpdates.mockReturnValue({
      updates: [],
      loading: false,
      error: new Error('boom'),
      lastUpdatedAt: null,
      retry: vi.fn(),
    })
    renderFeedTab()

    expect(screen.getByRole('alert')).toHaveTextContent('Hindi makuha ang mga update')
    expect(screen.getByText('Hindi nag-a-update ang feed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Subukan ulit' })).toBeInTheDocument()
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument()
  })
})
