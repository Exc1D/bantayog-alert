import { cleanup, act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setHomeTown } from '../../hooks/useHomeTown.js'
import { setLanguage } from '../../hooks/useLanguage.js'
import type { PublicIncident } from '../MapTab/types.js'
import {
  DAILY_QUESTIONS,
  earnedGifts,
  localDay,
  nextGift,
  questionForDay,
} from './daily-questions.js'
import { HomeDataProvider, type HomeDataContextValue } from './HomeDataContext.js'
import { HomeTab } from './index.js'

const usePublicIncidentsMock = vi.hoisted(() => vi.fn())

vi.mock('../../hooks/usePublicIncidents.js', () => ({
  usePublicIncidents: usePublicIncidentsMock,
}))
vi.mock('../../services/firebase.js', () => ({ db: vi.fn(), hasFirebaseConfig: () => false }))

const NOW = new Date(2026, 5, 10, 9, 0).getTime()

const flood: PublicIncident = {
  id: 'i1',
  reportType: 'flood',
  severity: 'high',
  status: 'verified',
  barangayId: 'Lag-on',
  municipalityLabel: 'Daet',
  publicLocation: { lat: 14.1, lng: 122.9 },
  submittedAt: NOW - 25 * 60_000,
}

const stormAlert = {
  id: 'a1',
  title: 'Signal No. 3 over Daet',
  body: 'Move inland before 6 PM.',
  severity: 'critical' as const,
  publishedAt: NOW - 60_000,
  publishedBy: 'pdrrmo',
}

const NO_DATA: HomeDataContextValue = {
  alerts: [],
  alertsLoading: false,
  alertsError: null,
  reports: [],
  reportsLoading: false,
  reportsError: null,
  unreadAlertCount: 0,
}

function answerWith(over: object = {}) {
  usePublicIncidentsMock.mockReturnValue({
    incidents: [],
    isComplete: true,
    checkedAt: NOW - 60_000,
    loading: false,
    error: null,
    ...over,
  })
}

function renderHome(over: Partial<HomeDataContextValue> = {}) {
  return render(
    <MemoryRouter>
      <HomeDataProvider value={{ ...NO_DATA, ...over }}>
        <HomeTab />
      </HomeDataProvider>
    </MemoryRouter>,
  )
}

const headline = () => screen.getByRole('heading', { level: 1 })
const isCalm = () => screen.getByTestId('town-scene').getAttribute('data-calm')

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] })
  localStorage.clear()
  setHomeTown('daet')
  answerWith()
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  act(() => {
    setLanguage('en')
  })
})

describe('Home', () => {
  it('asks which town to watch, and reads nothing until it knows', () => {
    setHomeTown(undefined)
    renderHome()
    expect(headline()).toHaveTextContent('Which town should I watch')
    expect(usePublicIncidentsMock).not.toHaveBeenCalled()

    fireEvent.change(screen.getByRole('combobox', { name: 'Your town' }), {
      target: { value: 'basud' },
    })

    expect(headline()).toHaveTextContent('No active reports in Basud')
    expect(screen.getByText(/^Last checked 8:59/)).toBeInTheDocument()
    expect(usePublicIncidentsMock).toHaveBeenLastCalledWith({ municipality: 'Basud' }, 7)
  })

  it('says how many reports are active and leads to them on the map', () => {
    answerWith({ incidents: [flood] })
    renderHome()

    expect(headline()).toHaveTextContent('Flood in Daet')
    expect(screen.getByText('1 active report, 25 minutes ago')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Flood: 1. See on the map' })).toHaveAttribute(
      'href',
      '/map?municipality=Daet&pin=i1',
    )
    expect(screen.getByRole('link', { name: 'See it on the map' })).toHaveAttribute(
      'href',
      '/map?municipality=Daet',
    )
    expect(isCalm()).toBe('false')
  })

  it('never looks calm when the town could not be checked', () => {
    answerWith({ error: new Error('offline'), isComplete: false })
    renderHome()

    expect(headline()).toHaveTextContent("I can't check Daet right now")
    expect(screen.getByText(/does not mean it is safe/)).toBeInTheDocument()
    expect(isCalm()).toBe('false')
    expect(screen.queryByRole('button', { name: 'Pet Bantay' })).not.toBeInTheDocument()
    expect(screen.queryByText("Bantay's question today")).not.toBeInTheDocument()
  })

  it('takes no clock for an all-clear after an order to leave', () => {
    const order = {
      ...stormAlert,
      ...{ kind: 'evacuation_order', title: 'Evacuation order. Leave now' },
      ...{ publishedAt: NOW - 7_200_000, endsAt: NOW - 60_000 },
    }
    const flood = { ...stormAlert, id: 'f', title: 'Flood', overNote: 'You can go home.' }
    renderHome({ alerts: [flood, order] })
    expect(screen.getByText('Evacuation order. No all-clear yet.')).toBeInTheDocument()
    expect(screen.queryByText("Bantay's question today")).not.toBeInTheDocument()
    expect(isCalm()).toBe('false')
  })

  it('puts an official emergency first and stops everything playful', () => {
    renderHome({ alerts: [stormAlert], unreadAlertCount: 1 })

    expect(headline()).toHaveTextContent('Signal No. 3 over Daet')
    expect(screen.getByRole('link', { name: /Read the alert/ })).toHaveAttribute('href', '/alerts')
    expect(isCalm()).toBe('false')
    expect(screen.queryByRole('button', { name: 'Pet Bantay' })).not.toBeInTheDocument()
    expect(screen.queryByText("Bantay's question today")).not.toBeInTheDocument()
  })

  it('shows the storm the signal stands for, and says what its wind can do', () => {
    renderHome({ alerts: [stormAlert] })
    expect(document.querySelector('header [data-sky]')).toHaveAttribute('data-sky', 'storm3')
    expect(
      screen.getByRole('link', {
        name: /What Signal No. 3 wind can do.*Trees can fall.*Told to leave\? Go now.*stay indoors/,
      }),
    ).toHaveAttribute('href', '/alerts')
  })

  it("never draws another town's signal, or damage no signal was raised for", () => {
    renderHome({ alerts: [{ ...stormAlert, municipalityIds: ['basud'] }] })
    expect(document.querySelector('header [data-sky]')).toHaveAttribute('data-sky', 'active')
    expect(screen.queryByText(/wind can do/)).not.toBeInTheDocument()

    cleanup()
    renderHome({ alerts: [{ ...stormAlert, title: 'Flood warning' }] })
    expect(document.querySelector('header [data-sky]')).toHaveAttribute('data-sky', 'emergency')
    expect(screen.queryByText(/wind can do/)).not.toBeInTheDocument()
  })

  it('mentions an emergency in another town instead of looking carefree', () => {
    renderHome({ alerts: [{ ...stormAlert, municipalityIds: ['basud'] }], unreadAlertCount: 1 })

    expect(headline()).toHaveTextContent('No active reports in Daet')
    expect(
      screen.getByRole('link', { name: /Official alert in Basud.*Signal No. 3 over Daet/ }),
    ).toHaveAttribute('href', '/alerts')
    expect(isCalm()).toBe('false')
    expect(screen.queryByText("Bantay's question today")).not.toBeInTheDocument()
  })

  it('shows the way out first when people have to leave', () => {
    localStorage.setItem(
      'bantayog_town:daet',
      JSON.stringify({
        shelters: { a: { name: 'Daet Gym', state: 'open', landmark: 'Plaza', updatedAt: NOW } },
      }),
    )
    const order = {
      ...{ ...stormAlert, id: 'e', kind: 'evacuation_order', title: 'Evacuation order. Leave now' },
      publishedAt: NOW - 120_000,
    }
    renderHome({ alerts: [stormAlert, order] })
    expect(headline()).toHaveTextContent('Evacuation order')
    const scene = within(screen.getByTestId('town-scene'))
    expect(scene.getByRole('link', { name: /Go to Daet Gym Open now. Plaza/ })).toHaveAttribute(
      'href',
      expect.stringContaining('google.com/maps'),
    )
    expect(scene.getByRole('link', { name: 'Call 911' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /911/ })).toHaveLength(1)
  })

  it('sends people to high ground, and to no ordinary shelter, when the sea comes', () => {
    localStorage.setItem(
      'bantayog_town:daet',
      JSON.stringify({ shelters: { a: { name: 'Beach Hall', state: 'open', updatedAt: NOW } } }),
    )
    renderHome({ alerts: [{ ...stormAlert, kind: 'tsunami_warning', title: 'Tsunami warning' }] })
    expect(screen.getAllByText('Go to high ground now').length).toBeGreaterThan(0)
    expect(screen.queryByText(/Beach Hall/)).not.toBeInTheDocument()
  })

  it('stops playing when a report means high danger, even without an alert', () => {
    answerWith({ incidents: [{ ...flood, severity: 'high' }] })
    renderHome()
    expect(screen.queryByText("Bantay's question today")).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Have these ready/ })).toBeInTheDocument()
  })

  it('shows every word of an official deadline', () => {
    const body = 'Leave the coast before 6 PM. Evacuation centers are open.'
    renderHome({ alerts: [{ ...stormAlert, body }] })
    expect(screen.getByText(body)).not.toHaveClass('line-clamp-6')
  })

  it('puts what is happening now after the calls for help, before the ordinary reports', () => {
    answerWith({ incidents: [flood] })
    renderHome({ alerts: [stormAlert] })
    const news = screen.getByRole('region', { name: 'Happening now in Daet' })
    const call = screen.getByRole('link', { name: 'Call 911' })
    const tile = screen.getByRole('link', { name: 'Fire' })
    expect(call.compareDocumentPosition(news)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(news.compareDocumentPosition(tile)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it("offers Daet's hotline in Daet, and only 911 in a town without its own", () => {
    renderHome()
    expect(screen.getByRole('link', { name: 'Call Daet MDRRMO' })).toBeInTheDocument()

    act(() => {
      setHomeTown('basud')
    })
    expect(screen.queryByRole('link', { name: 'Call Daet MDRRMO' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call 911' })).toBeInTheDocument()
  })

  it('starts a report of the tapped kind in one tap', () => {
    renderHome()
    expect(screen.getByRole('link', { name: 'Fire' })).toHaveAttribute('href', '/report?type=fire')
    expect(screen.getByRole('link', { name: 'Someone is trapped' })).toHaveAttribute(
      'href',
      '/report?need=trapped',
    )
    expect(screen.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911')
  })

  it('lets a calm Bantay be petted', () => {
    const { container } = renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Pet Bantay' }))
    expect(container.querySelector('.bantay-hop')).toBeInTheDocument()
  })

  it('does not play beside a closed bridge, and says which roads to look at', () => {
    const closeBridge = (updatedAt: number) => {
      const location = { lat: 14.1, lng: 122.9 }
      const bridge = { id: 'r1', name: 'Gaboc bridge', state: 'closed', location, updatedAt }
      localStorage.setItem('bantayog_town:daet', JSON.stringify({ roads: [bridge] }))
      return renderHome()
    }
    const { unmount } = closeBridge(NOW - 30 * 60_000)
    expect(isCalm()).toBe('false')
    expect(screen.queryByRole('button', { name: 'Pet Bantay' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^1 road to watch for\./ })).toBeVisible()
    unmount()
    // After half a day nobody knows if it still holds. The road stays in the list.
    closeBridge(NOW - 20 * 3_600_000)
    expect(isCalm()).toBe('true')
  })
})

describe('daily question', () => {
  const question = questionForDay(localDay(NOW), 'en')

  it('explains the answer, counts a paw and remembers both', () => {
    const { unmount } = renderHome()
    fireEvent.click(screen.getByRole('button', { name: question.options[question.answer] }))
    expect(screen.getByText(question.why)).toBeInTheDocument()

    unmount()
    renderHome()
    expect(screen.getByText(question.why)).toBeInTheDocument()
    expect(screen.getByText(/1 paw print\./)).toBeInTheDocument()
  })

  it('teaches the right answer after a wrong one, and still gives the paw', () => {
    renderHome()
    fireEvent.click(
      screen.getByRole('button', { name: question.options[question.answer === 0 ? 1 : 0] }),
    )
    expect(
      screen.getByText(new RegExp(`The answer: ${question.options[question.answer]}`)),
    ).toBeInTheDocument()
    expect(screen.getByText(/1 paw print\./)).toBeInTheDocument()
  })

  it('keeps every paw after days away and asks something new', () => {
    localStorage.setItem(
      'bantayog_daily_question',
      JSON.stringify({ day: localDay(NOW) - 9, choice: 0, paws: 4 }),
    )
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: question.options[question.answer] }))
    expect(screen.getByText(/5 paw prints\./)).toBeInTheDocument()
  })

  it('gives the town something new at set numbers of paw prints', () => {
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: question.options[question.answer] }))
    expect(screen.getByText('New in your town: flowers!')).toBeInTheDocument()
    expect(earnedGifts(7)).toEqual(['flowers', 'boat', 'carabao'])
    expect(nextGift(7)).toEqual({ gift: 'kite', pawsLeft: 7 })
    expect(nextGift(14)).toBeNull()
  })

  it('has the same answer in both languages', () => {
    for (const { en, fil } of DAILY_QUESTIONS) expect(fil.answer).toBe(en.answer)
  })
})

describe('go-bag', () => {
  it('ticks items off and remembers them', () => {
    const { unmount } = renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Water' }))
    expect(screen.getByText(/1 of 12/)).toBeInTheDocument()

    unmount()
    renderHome()
    expect(screen.getByRole('button', { name: 'Water' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('celebrates when everything is packed', () => {
    renderHome()
    const bag = screen.getByRole('region', { name: /go.bag/i })
    for (const item of within(bag).getAllByRole('button')) fireEvent.click(item)
    expect(screen.getByRole('heading', { name: /^Your go.bag is ready!$/ })).toBeInTheDocument()
  })

  it('becomes a plain checklist in an emergency, one tap away', () => {
    localStorage.setItem('bantayog_go_bag', JSON.stringify(['water', 'food']))
    renderHome({ alerts: [stormAlert] })
    fireEvent.click(screen.getByRole('button', { name: /Have these ready/ }))

    expect(screen.getByRole('heading', { name: 'Have these ready' })).toBeInTheDocument()
    expect(screen.getByText(/^Not packed yet: Flashlight, Medicine/)).toBeInTheDocument()
    expect(screen.getByText(/^Keep your go.bag ready/)).toBeInTheDocument()
    expect(screen.queryByText(/of 12/)).not.toBeInTheDocument()
  })
})
