import '@testing-library/jest-dom/vitest'
import { expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const now = vi.hoisted(() => ({
  me: null as object | null,
  isKnown: true,
  open: [] as object[],
  sos: [] as object[],
  photos: [] as object[],
  alerts: [] as object[],
  line: 'live',
  reach: 'yes',
  setDuty: vi.fn(),
  turnOn: vi.fn(),
}))
vi.mock('../data/Jobs', () => ({
  useJobs: () => ({ uid: 'u', open: now.open, sos: now.sos, loose: [], line: now.line }),
}))
vi.mock('../data/Reach', () => ({ useReach: () => ({ state: now.reach, turnOn: now.turnOn }) }))
vi.mock('../data/useMe', () => ({
  useMe: () => ({ me: now.me, setDuty: now.setDuty, isKnown: now.isKnown }),
}))
vi.mock('../hooks/useOffice', () => ({ useOffice: () => ({ name: 'the office', phone: '1' }) }))
vi.mock('../hooks/useOfficialAlerts', async (original) => ({
  ...(await original<object>()),
  useOfficialAlerts: () => ({ alerts: now.alerts }),
}))
vi.mock('../app/firebase', () => ({ db: {} }))
vi.mock('../job/JobScreen', () => ({ JobScreen: () => null }))
vi.mock('./Frame', () => ({ Frame: ({ children }: { children: React.ReactNode }) => children }))

const { NowPage } = await import('./NowPage')
vi.mock('../data/photos', () => ({ usePhotos: () => now.photos }))
const { backAt, lastTold } = await import('../data/seen-jobs')

const ME = { townId: 'daet', duty: 'available' }
function show(more: Partial<typeof now> = {}) {
  Object.assign(
    now,
    { me: ME, isKnown: true, open: [], sos: [], photos: [], line: 'live', reach: 'yes' },
    more,
  )
  return render(
    <MemoryRouter>
      <NowPage uid="u" />
    </MemoryRouter>,
  )
}
const title = () => screen.getByRole('heading', { level: 1 }).textContent

it('says "you can be called" only when phone, line and office all say so', () => {
  const cases: [Partial<typeof now>, string][] = [
    [{}, 'You can be called'],
    [{ me: null }, 'Checking…'],
    [{ reach: 'checking' }, 'Checking…'],
    [{ line: 'opening' }, 'Checking…'],
    [{ line: 'lost' }, 'No signal'],
    [{ reach: 'denied' }, 'This phone will not ring'],
    [{ reach: 'not_asked' }, 'This phone will not ring yet'],
    [{ reach: 'broken' }, 'This phone may not ring'],
    [{ me: { ...ME, duty: 'off_duty' } }, 'You are off duty'],
    [{ open: [{ now: 'stopped', waiting: [], refused: [] }] }, 'Not free yet'],
  ]
  for (const [more, words] of cases) {
    const { unmount } = show(more)
    expect(title()).toBe(words)
    unmount()
  }
})

it('does not say that the office cannot send them before the office knows', () => {
  const me = { ...ME, duty: 'off_duty' }
  const { unmount } = show({ me, isKnown: false, line: 'lost' })
  expect(screen.getByRole('status')).toHaveTextContent('They can still send you')
  unmount()
  show({ me })
  expect(screen.getByRole('status')).toHaveTextContent('The office cannot send you')
})

it('takes a break with a reason, and comes back with one tap', async () => {
  const { unmount } = show()
  await userEvent.click(screen.getByRole('button', { name: /can't be sent now/i }))
  // Long enough to read the choices.
  const later = performance.now() + 1_000
  vi.spyOn(performance, 'now').mockReturnValue(later)
  await userEvent.click(screen.getByRole('button', { name: 'My shift is over' }))
  vi.restoreAllMocks()
  expect(now.setDuty).toHaveBeenCalledWith('off_duty', 'My shift is over')
  unmount()
  show({ me: { ...ME, duty: 'off_duty' } })
  await userEvent.click(screen.getByRole('button', { name: "I'm ready again" }))
  expect(now.setDuty).toHaveBeenLastCalledWith('available')
})

it('offers a quiet minute after a job, and a game only on other days', () => {
  const back = (at = Date.now()) => {
    localStorage.setItem('bantayog.responder.' + backAt('u'), String(at))
  }
  const offer = () => {
    const { unmount } = show()
    const found = screen.queryByRole('button', { name: 'Take a breath' }) !== null
    expect(screen.queryByRole('button', { name: 'Practice' }) === null).toBe(found)
    unmount()
    return found
  }
  expect(offer()).toBe(false)
  back()
  expect(offer()).toBe(true)
  back(Date.now() - 3 * 3_600_000)
  expect(offer()).toBe(false)
})

it('makes no jokes while an SOS is open', () => {
  show({ sos: [{ id: 'j' }] })
  expect(screen.queryByRole('button', { name: /Bantay/ })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Practice' })).toBeNull()
})

it('never says that the office has a photo that is still on this phone', () => {
  const update = { kind: 'answer', words: 'Show it.', text: 'A photo', photoUploadId: 'p' }
  localStorage.setItem(
    'bantayog.responder.' + lastTold('u'),
    JSON.stringify({ update, at: Date.now() }),
  )
  const photo = { id: 'p', uid: 'u', state: 'ready', at: Date.now() }
  const { unmount } = show({ photos: [photo] })
  expect(screen.queryByText(/The office has this/)).toBeNull()
  expect(screen.getByText('A photo: Sending…')).toBeInTheDocument()
  unmount()
  show()
  expect(screen.getByText(/The office has this/)).toBeInTheDocument()
})

it('shows an order to leave before a newer "No classes", and says that there is more', () => {
  const sent = { affectedMunicipalityIds: ['daet'] }
  now.alerts = [
    { id: 'a', hazardType: 'class_suspension', ...sent, publishedAtMillis: Date.now() - 1_000 },
    { id: 'b', hazardType: 'evacuation_order', ...sent, publishedAtMillis: Date.now() - 60_000 },
  ]
  show()
  expect(screen.getByText('Evacuation order. Leave now')).toBeVisible()
  expect(screen.getByText('1 more warning')).toBeVisible()
  expect(screen.queryByText('No classes')).toBeNull()
  now.alerts = []
})

it('keeps an order to leave in front after its end time, until the office ends it', () => {
  const HOUR = 3_600_000
  const sent = { affectedMunicipalityIds: ['daet'], publishedAtMillis: Date.now() - 60 * HOUR }
  const order = { id: 'b', hazardType: 'evacuation_order', ...sent }
  const news = { id: 'a', hazardType: 'class_suspension', ...sent }
  now.alerts = [news, { ...order, endsAtMillis: Date.now() - 25 * HOUR }]
  show()
  expect(screen.getByText('Evacuation order. Leave now')).toBeVisible()
  expect(screen.getByText(/The office has not said that it is over/)).toBeVisible()
  cleanup()
  // An office can forget it. After a week it is no news any more.
  now.alerts = [news, { ...order, endsAtMillis: Date.now() - 8 * 24 * HOUR }]
  show()
  expect(screen.getByText('No classes')).toBeVisible()
  now.alerts = []
})

it('shows no warning that is over', () => {
  const sent = { publishedAtMillis: Date.now() - 60_000, affectedMunicipalityIds: ['labo'] }
  now.alerts = [
    { id: 'b', message: 'The river is high', ...sent, overNote: 'Go home' },
    { id: 'a', message: 'Strong wind', ...sent },
    { id: 'c', message: 'Leave the shore', ...sent, affectedMunicipalityIds: ['daet'] },
  ]
  show()
  // Their own town comes first, and the town is always named.
  expect(screen.getByText('Leave the shore')).toBeVisible()
  expect(screen.getByText('For Daet')).toBeVisible()
  now.alerts = now.alerts.slice(0, 2)
  cleanup()
  show()
  expect(screen.queryByText('The river is high')).toBeNull()
  expect(screen.getByText('Strong wind')).toBeVisible()
  now.alerts = []
})
