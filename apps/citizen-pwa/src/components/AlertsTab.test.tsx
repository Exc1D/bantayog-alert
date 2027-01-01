import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { setLanguage } from '../hooks/useLanguage.js'

const mockAlerts = vi.fn()
const markAsRead = vi.hoisted(() => vi.fn())

vi.mock('../hooks/useAlerts.js', () => ({
  useAlerts: () => mockAlerts(),
}))

vi.mock('../hooks/useAlertReadState.js', () => ({
  useAlertReadState: () => ({
    markAsRead,
    isUnread: (id: string) => id === 'unread-alert',
    unreadCount: (ids: string[]) => ids.filter((id) => id === 'unread-alert').length,
    readAlerts: {},
  }),
}))

import { setHomeTown } from '../hooks/useHomeTown.js'
import { useLiveReports } from '../hooks/useLiveReports.js'
import { AlertsTab } from './AlertsTab'

describe('AlertsTab', () => {
  it('renders without crashing', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: false })
    const { container } = render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(container).toBeInTheDocument()
  })

  it('shows empty state when no alerts', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: false })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText('No active alerts')).toBeInTheDocument()
  })

  it.each([
    ['evacuation_order', /^1Leave now/],
    ['tsunami_warning', /^1Go to high ground now/],
    ['flood_advisory', /^1Listen to your barangay/],
  ])('says what to do for %s', (kind, first) => {
    const alert = { id: 'a', title: 'x', body: '', severity: 'critical', publishedAt: Date.now() }
    mockAlerts.mockReturnValue({ alerts: [{ ...alert, kind }], loading: false })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    const steps = within(screen.getByRole('region', { name: 'What to do now' }))
    expect(steps.getAllByRole('listitem')[0]).toHaveTextContent(first)
  })

  it('renders issuedBy row when present', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'a1',
          title: 'Flood Warning',
          body: 'Rising water levels',
          severity: 'high',
          publishedAt: Date.now(),
          issuedBy: 'Daet MDRRMO',
        },
      ],
      loading: false,
    })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText('Issued by: Daet MDRRMO')).toBeInTheDocument()
  })

  it('does not render issuedBy row when absent', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'a1',
          title: 'Flood Warning',
          body: 'Rising water levels',
          severity: 'high',
          publishedAt: Date.now(),
        },
      ],
      loading: false,
    })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.queryByText(/Issued by:/)).not.toBeInTheDocument()
  })

  it('shows loading skeletons when loading=true', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: true })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText('Alerts')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Loading alerts')
    expect(screen.queryByText('No active alerts')).not.toBeInTheDocument()
  })

  it('shows error state when error is set', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: false, error: new Error('Network failure') })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText('Could not load alerts')).toBeInTheDocument()
    // Raw Firestore messages are English-only and meaningless to residents.
    expect(screen.getByText(/does not mean it is safe/)).toBeInTheDocument()
    expect(screen.queryByText('Network failure')).not.toBeInTheDocument()
  })

  it('shows critical alert strip for critical severity', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'c1',
          title: 'Emergency',
          body: 'Evacuate now',
          severity: 'critical',
          publishedAt: Date.now(),
        },
      ],
      loading: false,
    })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByRole('region', { name: 'In effect now' })).toBeInTheDocument()
    const steps = screen.getByRole('heading', { name: 'What to do now' })
    const call = screen.getByRole('link', { name: 'Call 911' })
    expect(steps.compareDocumentPosition(call)).toBe(Node.DOCUMENT_POSITION_PRECEDING)
  })

  it('files an old critical alert under Earlier and calls nothing active', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'old',
          title: 'Last week',
          body: 'body',
          severity: 'critical',
          publishedAt: Date.now() - 7 * 24 * 3_600_000,
        },
      ],
      loading: false,
    })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByRole('heading', { name: 'Earlier' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'In effect now' })).not.toBeInTheDocument()
  })

  const surge = {
    id: 'unread-alert',
    title: 'Storm surge',
    body: 'Leave the shore now.',
    severity: 'critical',
    publishedAt: Date.now(),
    municipalityIds: ['daet'],
  }

  it('shows a lone alert whole, with who to call, and counts it as read', () => {
    mockAlerts.mockReturnValue({ alerts: [surge], loading: false })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.queryByTestId('alert-card-unread-alert')).not.toBeInTheDocument()
    expect(screen.getByText('Leave the shore now.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911')
    expect(markAsRead).toHaveBeenCalledWith('unread-alert')
  })

  it('offers a call and the towns inside an opened alert, but no call for an old one', () => {
    const old = { ...surge, id: 'old', title: 'Old', publishedAt: Date.now() - 7 * 24 * 3_600_000 }
    mockAlerts.mockReturnValue({
      alerts: [surge, { ...surge, id: 'b', title: 'Second' }, old],
      loading: false,
    })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    fireEvent.click(screen.getByTestId('alert-card-b'))
    const opened = within(screen.getByRole('dialog', { name: 'Second' }))
    expect(opened.getByRole('link', { name: 'Call 911' })).toBeInTheDocument()
    expect(opened.getByText('Daet')).toBeInTheDocument()
    // Never Daet's number for a phone that has not chosen a town.
    expect(opened.queryByRole('link', { name: /MDRRMO/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByTestId('alert-card-old'))
    const openedOld = within(screen.getByRole('dialog', { name: 'Old' }))
    expect(openedOld.queryByRole('link')).not.toBeInTheDocument()
  })

  it('says when it last checked, and explains the typhoon signals', () => {
    mockAlerts.mockReturnValue({
      alerts: [],
      loading: false,
      checkedAt: new Date(2026, 5, 10, 9, 5).getTime(),
    })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText(/Last checked 9:05/)).toBeInTheDocument()
    expect(screen.getByText('What Signal No. 1 wind can do')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('slider', { name: 'Typhoon signal' }), {
      target: { value: '3' },
    })
    expect(screen.getByText('Moderate to significant threat')).toBeInTheDocument()
    expect(screen.getByText('Told to leave? Go now. If not, stay indoors.')).toBeInTheDocument()
    expect(
      screen.getByText('Winds of 89–117 km/h can arrive within 18 hours of the signal going up.'),
    ).toBeInTheDocument()
  })

  it('never tells people to stay in without first saying that an order to leave wins', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: false })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText('Example only')).toBeInTheDocument()
    for (const value of ['3', '4', '5']) {
      fireEvent.change(screen.getByRole('slider', { name: 'Typhoon signal' }), {
        target: { value },
      })
      expect(screen.getByText(/^Told to leave\? Go/)).toBeInTheDocument()
    }
  })

  it('shares the live reports Home saw, instead of a carefree sky', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: false })
    setHomeTown('daet')
    useLiveReports.setState({ townId: 'daet', count: 3 })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByRole('link', { name: '3 active reports in Daet' })).toHaveAttribute(
      'href',
      '/map',
    )
    expect(document.querySelector('header')).toHaveAttribute('data-calm', 'false')
    useLiveReports.setState({ townId: '', count: 0 })
    localStorage.clear()
  })

  it('stops calling a warning active once it is over, and says what to do now', () => {
    const flood = {
      ...{ id: 'a1', title: 'Flood', body: 'Go up.', severity: 'high' },
      // The phone was open when it ended, and its clock may be behind.
      ...{ publishedAt: Date.now(), endsAt: Date.now() + 60_000, overNote: 'You can go home.' },
    }
    mockAlerts.mockReturnValue({ alerts: [flood], loading: false })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText('No active alerts')).toBeInTheDocument()
    expect(screen.getByText('It is over. You can go home.')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('alert-card-a1'))
    const sheet = within(screen.getByRole('dialog'))
    expect(sheet.getByText('It is over. You can go home.')).toBeInTheDocument()
  })

  const order = {
    ...{ id: 'e', title: 'Evacuation order. Leave now', body: 'Go.', kind: 'evacuation_order' },
    ...{ severity: 'critical', publishedAt: Date.now(), municipalityIds: ['daet'] },
  }

  it('sends nobody home because one warning is over while an order to leave still holds', () => {
    const over = { ...surge, title: 'Flood', severity: 'high', overNote: 'You can go home.' }
    mockAlerts.mockReturnValue({ alerts: [over, order], loading: false })
    setHomeTown('daet')
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.queryByText(/You can go home/)).not.toBeInTheDocument()
    expect(screen.getByText(/Do not go home yet/)).toHaveTextContent('Evacuation order')
    fireEvent.click(screen.getByTestId('alert-card-unread-alert'))
    expect(screen.getByRole('dialog')).not.toHaveTextContent('You can go home')
    localStorage.clear()
  })

  it('tells nobody to leave because of an order for another town', () => {
    mockAlerts.mockReturnValue({ alerts: [order], loading: false })
    setHomeTown('basud')
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText('For Daet, not Basud')).toBeInTheDocument()
    expect(screen.queryByText(/^Leave now\./)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Where to go/ })).not.toBeInTheDocument()
    localStorage.clear()
  })

  it('sends nobody home from the next town while the order in their own still holds', () => {
    const over = { ...surge, title: 'Flood', overNote: 'You can go home.' }
    const ended = { ...over, municipalityIds: ['daet'] }
    mockAlerts.mockReturnValue({ alerts: [ended, order], loading: false })
    setHomeTown('basud')
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.queryByText(/You can go home/)).not.toBeInTheDocument()
    expect(screen.getByText(/Do not go home yet/)).toHaveTextContent('Evacuation order, Daet')
    fireEvent.click(screen.getByTestId('alert-card-unread-alert'))
    expect(screen.getByRole('dialog')).not.toHaveTextContent('You can go home')
  })

  describe('an order to leave that only ran out of time', () => {
    const ranOut = { ...order, publishedAt: Date.now() - 7_200_000, endsAt: Date.now() - 1 }
    const flood = { ...surge, title: 'Flood', kind: 'flood', overNote: 'You can go home.' }

    it('is no all-clear', () => {
      mockAlerts.mockReturnValue({ alerts: [flood, ranOut], loading: false })
      setHomeTown('daet')
      render(<AlertsTab />, { wrapper: MemoryRouter })
      expect(screen.queryByText(/You can go home/)).not.toBeInTheDocument()
      expect(screen.getByText(/nobody has said you can go home yet/)).toBeInTheDocument()
      expect(screen.queryByText(/Leave now/)).not.toBeInTheDocument()
      expect(screen.getByText('Evacuation order. No all-clear yet.')).toBeInTheDocument()
      expect(document.querySelector('header')).toHaveAttribute('data-calm', 'false')
    })

    it('is settled once an official ends a later order', () => {
      const ended = { ...order, id: 'l', overNote: 'You can go home.', endsAt: Date.now() }
      mockAlerts.mockReturnValue({ alerts: [ended, ranOut], loading: false })
      setHomeTown('daet')
      render(<AlertsTab />, { wrapper: MemoryRouter })
      expect(screen.getByText(/You can go home/)).toBeInTheDocument()
      expect(screen.queryByText(/No all-clear yet/)).not.toBeInTheDocument()
    })
  })

  it('keeps the sky and the words calm when only the next town has to leave', () => {
    mockAlerts.mockReturnValue({ alerts: [order], loading: false })
    setHomeTown('basud')
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.queryByText(/Leave now/)).not.toBeInTheDocument()
    expect(document.querySelector('[data-sky]')).not.toHaveAttribute('data-sky', 'emergency')
  })

  it('counts only what is in effect in this town', () => {
    const rain = { ...surge, id: 'r', title: 'Rain', kind: 'rain', municipalityIds: ['basud'] }
    mockAlerts.mockReturnValue({ alerts: [order, rain], loading: false })
    setHomeTown('basud')
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.queryByText(/official alerts in effect/)).not.toBeInTheDocument()
  })

  it('puts high ground before the evacuation center when the sea comes too', () => {
    const wave = { ...order, id: 'w', title: 'Tsunami', kind: 'tsunami_warning' }
    mockAlerts.mockReturnValue({ alerts: [order, wave], loading: false })
    setHomeTown('daet')
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('alert-card-e')).toHaveTextContent('High ground first.')
    expect(screen.queryByRole('heading', { name: /Where to go/ })).not.toBeInTheDocument()
  })

  it('calls a warning that ran out neither new nor a danger', () => {
    const hour = 60 * 60_000
    const ended = { ...surge, publishedAt: Date.now() - 2 * hour, endsAt: Date.now() - 1 }
    mockAlerts.mockReturnValue({ alerts: [ended], loading: false })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    const card = screen.getByTestId('alert-card-unread-alert')
    expect(card).toHaveTextContent(/Until \d/)
    expect(card).not.toHaveTextContent(/New|danger/i)
  })

  it('leads with the order to leave, also when a newer alert is as serious', () => {
    const storm = { ...surge, id: 's', title: 'Signal', publishedAt: Date.now() + 1 }
    mockAlerts.mockReturnValue({ alerts: [storm, order], loading: false })
    setHomeTown('daet')
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('alert-card-s')).toBeInTheDocument()
    expect(screen.getByText(/^Leave now\./)).toBeInTheDocument()
  })

  it('names the towns an alert covers', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'a1',
          title: 'Flood',
          body: 'body',
          severity: 'high',
          publishedAt: Date.now(),
          municipalityIds: ['daet', 'basud'],
        },
      ],
      loading: false,
    })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText('Daet, Basud')).toBeInTheDocument()
  })

  it('marks only the unread alert as new', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'unread-alert',
          title: 'Alert 1',
          body: 'body',
          severity: 'low',
          publishedAt: Date.now(),
        },
        {
          id: 'read-alert',
          title: 'Alert 2',
          body: 'body',
          severity: 'low',
          publishedAt: Date.now(),
        },
      ],
      loading: false,
    })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getAllByText('New')).toHaveLength(1)
    expect(screen.getByTestId('alert-card-unread-alert')).toHaveTextContent('New')
  })

  it('renders multiple alert cards', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        { id: 'a1', title: 'Low Alert', body: 'body', severity: 'low', publishedAt: Date.now() },
        { id: 'a2', title: 'High Alert', body: 'body', severity: 'high', publishedAt: Date.now() },
      ],
      loading: false,
    })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText('Low Alert')).toBeInTheDocument()
    expect(screen.getByText('High Alert')).toBeInTheDocument()
    expect(screen.getByTestId('alert-card-a1')).toBeInTheDocument()
    // The serious one is shown whole, so it is no card to open.
    expect(screen.queryByTestId('alert-card-a2')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Also in effect' })).toBeInTheDocument()
  })
})

describe('AlertsTab in Filipino', () => {
  afterEach(() => {
    setLanguage('en')
  })

  const critical = {
    id: 'unread-alert',
    title: 'Babala sa baha',
    body: 'Lumikas sa mataas na lugar.',
    severity: 'critical',
    publishedAt: Date.now() - 5 * 60_000,
    issuedBy: 'Daet MDRRMO',
  }

  it('reads the list in Filipino', () => {
    setLanguage('fil')
    mockAlerts.mockReturnValue({ alerts: [critical], loading: false, error: null })
    const { container } = render(<AlertsTab />, { wrapper: MemoryRouter })

    expect(container.firstElementChild).toHaveAttribute('lang', 'fil')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Mga Alerto')
    expect(screen.getByRole('region', { name: 'May bisa ngayon' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Ano ang gagawin ngayon' })).toBeInTheDocument()
    expect(screen.getByText('Kritikal ang panganib')).toBeInTheDocument()
    expect(screen.getByText('Inilabas ng: Daet MDRRMO')).toBeInTheDocument()
    expect(screen.getByText('5 min ang nakaraan')).toBeInTheDocument()
  })

  it('reads the alert detail sheet in Filipino', () => {
    setLanguage('fil')
    mockAlerts.mockReturnValue({
      alerts: [{ ...critical, id: 'second', title: 'Bagyo' }, critical],
      loading: false,
      error: null,
    })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    fireEvent.click(screen.getByTestId('alert-card-unread-alert'))

    const dialog = screen.getByRole('dialog', { name: 'Babala sa baha' })
    expect(dialog.closest('[lang]')).toHaveAttribute('lang', 'fil')
    expect(dialog).toHaveTextContent('Inilabas ng: Daet MDRRMO')
    expect(dialog).toHaveTextContent('Kritikal ang panganib')
    expect(screen.getAllByRole('button', { name: 'Isara' }).length).toBeGreaterThan(0)
  })

  it('reads the empty and error states in Filipino', () => {
    setLanguage('fil')
    mockAlerts.mockReturnValue({ alerts: [], loading: false, error: null })
    const { unmount } = render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByText('Walang aktibong alerto')).toBeInTheDocument()
    unmount()

    mockAlerts.mockReturnValue({ alerts: [], loading: false, error: new Error('offline') })
    render(<AlertsTab />, { wrapper: MemoryRouter })
    expect(screen.getByRole('alert')).toHaveTextContent('Hindi makuha ang mga alerto')
    expect(screen.getByRole('alert')).toHaveTextContent('Hindi ibig sabihin nito na ligtas na.')
  })
})
