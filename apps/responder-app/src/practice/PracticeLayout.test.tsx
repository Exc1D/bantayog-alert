import '@testing-library/jest-dom/vitest'
import { beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { JobsContext, type Jobs } from '../data/Jobs'
import type { JobNow } from '../data/job'

const firestore = vi.hoisted(() => ({ doc: vi.fn(), onSnapshot: vi.fn(() => () => undefined) }))
vi.mock('firebase/firestore', async (original) => ({
  ...(await original<typeof import('firebase/firestore')>()),
  ...firestore,
}))
vi.mock('../app/firebase', () => ({ db: {}, functions: {}, auth: {}, rtdb: {} }))
vi.mock('../data/office', () => ({ outbox: {}, keepSending: vi.fn() }))
vi.mock('../data/useMe', () => ({ useMe: () => ({ me: { townId: 'daet' } }) }))
vi.mock('../data/dead-line', () => ({ suspectLine: vi.fn() }))
vi.mock('../hooks/useMyPlace', () => ({ useMyPlace: () => null }))
vi.mock('../hooks/useOffice', () => ({
  NATIONAL: { name: '911', phone: '911' },
  useOffice: () => ({ name: 'Daet MDRRMO', phone: '0547211216' }),
}))
vi.mock('../lib/alarm', () => ({
  ...{ ring: () => () => undefined, keepBeeping: () => () => undefined },
  ...{ tick: vi.fn(), cheer: vi.fn() },
}))
vi.mock('../data/photos', () => ({ usePhotos: () => [] }))
const { Interrupts } = await import('../job/Interrupts')
const { PracticeLayout } = await import('./PracticeLayout')
const { PracticeJobPage, PracticePage, PracticeSosPage } = await import('./PracticePage')
const { setLanguage } = await import('../lib/language')

const real = { tell: vi.fn(), callForHelp: vi.fn(), undo: vi.fn(), know: vi.fn() }
const jobs = (open: JobNow[] = [], line: Jobs['line'] = 'live'): Jobs => ({
  ...{
    uid: 'u',
    ended: [],
    sos: [],
    loose: [],
    ask: undefined,
    rollCall: undefined,
    ready: true,
    line,
    open,
  },
  ...real,
  tell: real.tell,
  closeSos: vi.fn(),
})
const router = () =>
  createMemoryRouter(
    [
      {
        element: (
          <Interrupts>
            <Outlet context="u" />
          </Interrupts>
        ),
        children: [
          { path: '/', element: <p>The start</p> },
          {
            element: <PracticeLayout />,
            children: [
              { path: '/practice', element: <PracticePage /> },
              { path: '/dispatches/practice', element: <PracticeJobPage /> },
              { path: '/dispatches/practice/sos', element: <PracticeSosPage /> },
            ],
          },
        ],
      },
    ],
    { initialEntries: ['/practice'] },
  )
const app = (pages: ReturnType<typeof router>, open?: JobNow[], line?: Jobs['line']) => (
  <JobsContext.Provider value={jobs(open, line)}>
    <RouterProvider router={pages} />
  </JobsContext.Provider>
)
const CALL: JobNow = {
  ...{ id: 'j1', reportId: 'r1', status: 'pending', stage: 'asked', now: 'asked' },
  ...{ type: 'flood', severity: 'high', town: 'Daet', townId: 'daet', barangay: 'Bagasbas' },
  ...{ landmark: '', pin: 'exact', sentAt: 1, changedAt: 1, answerBy: 0 },
  ...{ waiting: [], refused: [], isCameraOn: false },
}
/** Every button is there long enough to be read. */
const realNow = performance.now.bind(performance)
let looked = 0
async function tap(name: RegExp | string) {
  const button = await screen.findByRole('button', { name })
  looked += 1_000
  fireEvent.click(button)
}

beforeEach(() => {
  cleanup()
  localStorage.clear()
  vi.clearAllMocks()
  vi.spyOn(performance, 'now').mockImplementation(() => realNow() + looked)
  setLanguage('en')
})

it('is the real call screen, says that it is practice, and tells the real office nothing', async () => {
  render(app(router()))
  await tap(/^Cat on the roof/)
  expect(await screen.findByText('PRACTICE. Nobody is called.')).toBeInTheDocument()
  expect(screen.getByText('Can you go?')).toBeInTheDocument()
  await tap("I'm going")
  expect(await screen.findByRole('button', { name: "I'm on my way" })).toBeInTheDocument()
  expect(real.tell).not.toHaveBeenCalled()
  expect(firestore.onSnapshot).not.toHaveBeenCalled()
})

it('opens neither the phone nor the map', async () => {
  render(app(router()))
  await tap(/^Cat on the roof/)
  const link = await screen.findByRole('link', { name: 'Call the office' })
  // fireEvent answers false when the page kept the browser from opening it.
  expect(fireEvent.click(link)).toBe(false)
  expect(screen.getByText('Practice: this would open the phone or the map.')).toBeInTheDocument()
})

it('is gone when a real call comes, also on the page of the SOS', async () => {
  const pages = router()
  const { rerender } = render(app(pages))
  await tap(/^Angry geese/)
  await tap("I'm going")
  await tap(/^SOS: I am in danger/)
  await tap('Yes, send SOS')
  expect(await screen.findByText(/This SOS goes nowhere/)).toBeInTheDocument()
  expect(real.callForHelp).not.toHaveBeenCalled()

  rerender(app(pages, [CALL]))
  expect(screen.getByText('Flood')).toBeInTheDocument()
  expect(screen.queryByText('PRACTICE. Nobody is called.')).toBeNull()
  expect(screen.getByText('This one is REAL. The practice is over.')).toBeInTheDocument()
})

it('does not hide that the phone has no signal for real', async () => {
  const pages = router()
  const { rerender } = render(app(pages))
  await tap(/^Cat on the roof/)
  rerender(app(pages, [], 'lost'))
  expect(screen.getByText(/no signal for real/)).toBeInTheDocument()
  expect(screen.queryByText('Connected')).toBeNull()
})

it('does not start while there is a real job', () => {
  render(app(router(), [{ ...CALL, stage: 'at_scene', now: 'at_scene' }]))
  expect(screen.getByText('The start')).toBeInTheDocument()
})
