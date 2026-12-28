import '@testing-library/jest-dom/vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { JobNow } from '../data/Jobs'
import type { Job } from '../data/job'
import type { Saved, Update } from '../data/outbox'

const jobs = vi.hoisted(() => ({
  now: {},
  tell: vi.fn(),
  undo: vi.fn(),
  know: vi.fn(),
}))
vi.mock('../data/Jobs', () => ({ UNDO_MS: 5_000, useJobs: () => ({ ...jobs, ...jobs.now }) }))
vi.mock('../hooks/useOffice', () => ({
  NATIONAL: { name: '911', phone: '911' },
  useOffice: () => ({ name: 'Daet MDRRMO', phone: '0547211216' }),
}))
vi.mock('../hooks/useCallerPhone', () => ({ useCallerPhone: () => '09171234567' }))
vi.mock('../hooks/useMyPlace', () => ({ useMyPlace: () => null }))
vi.mock('../lib/alarm', () => ({ ring: () => undefined, beep: () => undefined }))
vi.mock('../components/StatusBar', () => ({ StatusBar: () => null }))

const { Interrupts } = await import('./Interrupts')
const { JobPage, SosPage } = await import('./JobPage')

const job = (more: Partial<JobNow> = {}): JobNow => ({
  ...{ id: 'j1', reportId: 'r1', status: 'pending', stage: 'asked', now: 'asked' },
  ...{ type: 'flood', severity: 'high', town: 'Daet', townId: 'daet', barangay: 'Bagasbas' },
  ...{ landmark: '', pin: 'exact', sentAt: 1, changedAt: 1, answerBy: 0 },
  ...{ waiting: [], refused: [] },
  ...more,
})
const at = (now: JobNow['now'], more: Partial<JobNow> = {}) => job({ now, stage: now, ...more })
const saved = (update: Update, more: Partial<Saved> = {}): Saved => ({
  ...{ id: 's1', uid: 'u', dispatchId: 'j1', update, at: Date.now(), heldUntil: 0 },
  ...more,
})

function show(open: JobNow[], { path = '/', ended = [] as Job[], line = 'live' } = {}) {
  jobs.now = { open, ended, loose: [], ready: true, line }
  render(
    <MemoryRouter initialEntries={[path]}>
      <Interrupts>
        <Routes>
          <Route path="/" element={<h1>The start</h1>} />
          <Route path="/dispatches/:dispatchId" element={<JobPage />} />
          <Route path="/dispatches/:dispatchId/sos" element={<SosPage />} />
        </Routes>
      </Interrupts>
    </MemoryRouter>,
  )
}
const tap = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
const JOB = { path: '/dispatches/j1' }

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
})

describe('a call', () => {
  it('takes the screen on any page, and one tap is yes', async () => {
    show([job()])
    expect(screen.queryByText('The start')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('Can you go?')
    // The server would answer later. The phone goes on at once.
    jobs.tell.mockImplementation(() => {
      jobs.now = { ...jobs.now, open: [at('said_yes')] }
    })
    await tap("I'm going")
    expect(jobs.tell).toHaveBeenCalledWith('j1', [{ kind: 'accept' }])
    expect(screen.getByRole('button', { name: "I'm on my way" })).toBeInTheDocument()
  })

  it('takes a no with the reason, which can be taken back', async () => {
    show([job()])
    await tap("I can't go")
    await tap('No vehicle')
    const no = [{ kind: 'decline', reason: 'No vehicle' }]
    expect(jobs.tell).toHaveBeenCalledWith('j1', no, { undoFor: 5_000 })
  })

  it('never hides the job they are on', () => {
    show([job({ id: 'j2', type: 'fire' }), at('on_the_way')], JOB)
    expect(screen.getByRole('button', { name: "I'm here" })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /another call: fire/i })).toBeInTheDocument()
  })
})

describe('on a job', () => {
  it('leaves with one tap, though the server wants two steps', async () => {
    show([at('said_yes', { status: 'accepted' })], JOB)
    await tap("I'm on my way")
    const steps = [
      { kind: 'step', to: 'acknowledged' },
      { kind: 'step', to: 'en_route' },
    ]
    expect(jobs.tell).toHaveBeenCalledWith('j1', steps, { undoFor: 5_000 })
  })

  it('puts undo where the button was, so a second tap cannot answer the next question', async () => {
    const waiting = [saved({ kind: 'step', to: 'en_route' }, { heldUntil: Date.now() + 4_000 })]
    show([at('on_the_way', { stage: 'said_yes', waiting })], JOB)
    expect(screen.queryByRole('button', { name: "I'm here" })).toBeNull()
    await tap('Undo')
    expect(jobs.undo).toHaveBeenCalledWith(['s1'])
  })

  it('says plainly what the office does not have, and what it did not take', () => {
    const waiting = [saved({ kind: 'step', to: 'on_scene' }, { at: 1 })]
    const refused = [saved({ kind: 'backup', reason: 'Ambulance' }, { id: 's2', isRefused: true })]
    show([at('at_scene', { stage: 'on_the_way', waiting, refused })], JOB)
    expect(screen.getByText(/the office does not have it yet/i)).toBeInTheDocument()
    expect(screen.getByText(/the office did not get this/i)).toBeInTheDocument()
  })

  it('finishes only with how it ended', async () => {
    show([at('at_scene', { status: 'on_scene' })], JOB)
    await tap("I'm done here")
    expect(jobs.tell).not.toHaveBeenCalled()
    await tap('Everyone here was helped')
    const done = [{ kind: 'finish', summary: 'Everyone here was helped' }]
    expect(jobs.tell).toHaveBeenCalledWith('j1', done, { undoFor: 5_000 })
  })
})

describe('SOS', () => {
  it('goes out when held, and not from a pocket', () => {
    vi.useFakeTimers()
    show([at('at_scene')], JOB)
    const button = screen.getByRole('button', { name: /^sos/i })
    fireEvent.pointerDown(button)
    vi.advanceTimersByTime(700)
    fireEvent.pointerUp(button)
    vi.advanceTimersByTime(5_000)
    expect(jobs.tell).not.toHaveBeenCalled()
    fireEvent.pointerDown(button)
    vi.advanceTimersByTime(1_600)
    vi.useRealTimers()
    expect(jobs.tell).toHaveBeenCalledWith('j1', [{ kind: 'sos' }])
  })

  it('works for a screen reader too, which cannot hold', async () => {
    show([at('at_scene')], JOB)
    await tap(/^sos/i)
    await tap('Yes, send SOS')
    expect(jobs.tell).toHaveBeenCalledWith('j1', [{ kind: 'sos' }])
  })

  it('never says it was sent before the office has it', () => {
    show([at('at_scene', { waiting: [saved({ kind: 'sos' })] })], { path: '/dispatches/j1/sos' })
    expect(screen.getByRole('alert')).toHaveTextContent(/^NOT SENT YET/)
  })

  it('stays in sight on every other page, and nothing covers its own', () => {
    const inDanger = at('at_scene', { sosAt: 5, news: { at: 9, what: ['place'] } })
    show([inDanger], { path: '/dispatches/j1/sos' })
    expect(screen.getByRole('alert')).toHaveTextContent('The office has your SOS')
  })

  it('shows as a bar on the start page', () => {
    show([at('at_scene', { sosAt: 5 })])
    expect(screen.getByRole('alert')).toHaveTextContent('The office has your SOS')
    expect(screen.getByText('The start')).toBeInTheDocument()
  })
})

describe('what the office changes', () => {
  it('stops them until they say they know that the job is off', async () => {
    show([], { ended: [at('called_off')] })
    expect(screen.getByText(/not needed there any more/i)).toBeInTheDocument()
    await tap('OK, I know')
    expect(jobs.know).toHaveBeenCalledWith('j1')
  })

  it('shows a changed place once, and tells the office that it was seen', async () => {
    show([at('on_the_way', { news: { at: 9, what: ['place'] } })], JOB)
    expect(screen.getByRole('alert')).toHaveTextContent('The place has changed')
    await tap('I saw this')
    const seen = [{ kind: 'say', text: 'Seen: the place has changed' }]
    expect(jobs.tell).toHaveBeenCalledWith('j1', seen)
  })

  it('says why a job opened from an alert is not here yet', () => {
    show([], { ...JOB, line: 'lost' })
    expect(screen.getByText('No signal for this job yet')).toBeInTheDocument()
  })
})
