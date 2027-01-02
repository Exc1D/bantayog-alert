import '@testing-library/jest-dom/vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { JobNow } from '../data/job'
import type { Job } from '../data/job'
import { toAsk, type AskNow } from '../data/ask'
import type { Saved, Update } from '../data/outbox'
import { rollCallField, type RollCallKind } from '@bantayog/shared-validators'
import { toRollCall, type RollCallNow } from '../data/roll-call'

const jobs = vi.hoisted(() => ({
  now: {},
  tell: vi.fn(),
  undo: vi.fn(),
  know: vi.fn(),
  callForHelp: vi.fn(),
  closeSos: vi.fn(),
}))
vi.mock('../hooks/useTownRecord', () => ({
  useTownRecord: () => null,
  useTownRecords: () => [],
}))
vi.mock('../data/Jobs', () => ({ UNDO_MS: 5_000, useJobs: () => ({ ...jobs, ...jobs.now }) }))
vi.mock('../app/firebase', () => ({ functions: {} }))
vi.mock('../data/dead-line', () => ({ suspectLine: () => undefined }))
vi.mock('../hooks/useOffice', () => ({
  NATIONAL: { name: '911', phone: '911' },
  useOffice: () => ({ name: 'Daet MDRRMO', phone: '0547211216' }),
}))
vi.mock('../hooks/useCaller', () => ({
  useCaller: () => ({ phone: '09171234567', words: 'Water is at the window' }),
}))
vi.mock('../lib/language', async (original) => {
  const language = await original<typeof import('../lib/language')>()
  language.setLanguage('en')
  return language
})
vi.mock('../hooks/useMyPlace', () => ({ useMyPlace: () => null }))
const alarm = vi.hoisted(() => ({
  ring: vi.fn(() => () => undefined),
  tick: vi.fn(),
  keepBeeping: vi.fn(() => () => undefined),
}))
vi.mock('../lib/alarm', () => alarm)
vi.mock('../components/StatusBar', () => ({ StatusBar: () => null }))

const photos = vi.hoisted(() => ({ keepPhoto: vi.fn(() => 'p1'), usePhotos: () => [] }))
vi.mock('../data/photos', () => photos)

const { guardTaps } = await import('../components/ui')
const { Interrupts } = await import('./Interrupts')
const { JobPage, SosPage } = await import('./JobPage')
const { sosState } = await import('./sos')

const job = (more: Partial<JobNow> = {}): JobNow => ({
  ...{ id: 'j1', reportId: 'r1', status: 'pending', stage: 'asked', now: 'asked' },
  ...{ type: 'flood', severity: 'high', town: 'Daet', townId: 'daet', barangay: 'Bagasbas' },
  ...{ landmark: '', pin: 'exact', sentAt: 1, changedAt: 1, answerBy: 0 },
  ...{ waiting: [], refused: [], isCameraOn: false },
  ...more,
})
const at = (now: JobNow['now'], more: Partial<JobNow> = {}) => job({ now, stage: now, ...more })
const saved = (update: Update, more: Partial<Saved> = {}): Saved => ({
  ...{ id: 's1', uid: 'u', dispatchId: 'j1', update, at: Date.now(), heldUntil: 0 },
  ...more,
})

const realNow = Date.now
const realPassed = performance.now.bind(performance)
let looked = 0

interface Show {
  path?: string
  ended?: Job[]
  loose?: Saved[]
  line?: string
  /** To somebody who is free. */
  ask?: AskNow
  /** To everybody at once. */
  rollCall?: RollCallNow
  /** Jobs that are over, with an SOS that is not. */
  sos?: JobNow[]
}
function show(open: JobNow[], options: Show = {}) {
  const { path = '/', ended = [], loose = [], line = 'live' } = options
  const sos = [...open, ...(options.sos ?? [])].filter((one) => sosState(one) !== 'none')
  jobs.now = {
    open,
    ended,
    sos,
    ask: options.ask,
    rollCall: options.rollCall,
    loose,
    ready: true,
    line,
  }
  const app = () => (
    <MemoryRouter initialEntries={[path]}>
      <Interrupts>
        <Routes>
          <Route path="/" element={<h1>The start</h1>} />
          <Route path="/dispatches/:dispatchId" element={<JobPage />} />
          <Route path="/dispatches/:dispatchId/sos" element={<SosPage />} />
        </Routes>
      </Interrupts>
    </MemoryRouter>
  )
  const { rerender } = render(app())
  /** Something came from the office. */
  return (news: object) => {
    jobs.now = { ...jobs.now, ...news }
    rerender(app())
  }
}
/** A shaking hand: the second tap comes before the eyes have read what is there now. */
const tapAtOnce = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
const tap = (name: string | RegExp) => {
  looked += 1_000
  return tapAtOnce(name)
}
/** Only the timers: what time it is stays as it is for `tap`. */
const holdTime = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
const JOB = { path: '/dispatches/j1' }

beforeEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  jobs.tell.mockReset()
  localStorage.clear()
  // Time never goes back, also not between tests.
  looked += 10_000
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + looked)
  vi.spyOn(performance, 'now').mockImplementation(() => realPassed() + looked)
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

  it('rings on when they go back without an answer', async () => {
    show([job()])
    await tap("I can't go")
    alarm.ring.mockClear()
    await tap('Go back')
    expect(alarm.ring).toHaveBeenCalled()
  })

  it('never hides the job they are on', () => {
    show([job({ id: 'j2', type: 'fire' }), at('on_the_way')], JOB)
    expect(screen.getByRole('button', { name: "I'm here" })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /another call fire/i })).toBeInTheDocument()
  })
})

describe('a tap that was meant for the screen before', () => {
  it('does not answer a call that came up under the thumb', async () => {
    show([job()])
    await tapAtOnce("I'm going")
    expect(jobs.tell).not.toHaveBeenCalled()
  })

  it('does not go through a question that is gone to what lies under it', async () => {
    guardTaps()
    show([at('at_scene')], JOB)
    await tap('Tell the office')
    await tap('Go back')
    await tapAtOnce('Tell the office')
    expect(screen.queryByText('We need more help')).toBeNull()
    await tap('Tell the office')
    expect(screen.getByText('We need more help')).toBeInTheDocument()
  })

  it('does not ask about danger, but a full hold still sends', async () => {
    show([at('at_scene')], JOB)
    await tap('Tell the office')
    await tap('Go back')
    const button = screen.getByRole('button', { name: /^sos/i })
    fireEvent.pointerDown(button)
    fireEvent.pointerUp(window)
    expect(screen.queryByText('Are you in danger?')).toBeNull()
    // Too long for a slip of the finger.
    fireEvent.pointerDown(button)
    looked += 600
    fireEvent.pointerUp(window)
    expect(screen.getByText('Are you in danger?')).toBeInTheDocument()
    holdTime()
    fireEvent.pointerDown(button)
    vi.advanceTimersByTime(1_600)
    vi.useRealTimers()
    expect(jobs.callForHelp).toHaveBeenCalled()
  })

  it('does not say "on my way" right after "I am going"', async () => {
    show([at('said_yes')], JOB)
    await tapAtOnce("I'm on my way")
    expect(jobs.tell).not.toHaveBeenCalled()
  })

  it('does not choose the kind of help', async () => {
    show([at('at_scene')], JOB)
    await tap('Tell the office')
    await tapAtOnce('We need more help')
    await tap('We need more help')
    await tapAtOnce('Police')
    expect(jobs.tell).not.toHaveBeenCalled()
    await tap('Ambulance')
    const help = [{ kind: 'backup', reason: 'Ambulance' }]
    expect(jobs.tell).toHaveBeenCalledWith('j1', help, { undoFor: 5_000 })
  })

  it('does not close the SOS when the finger that held it is lifted', () => {
    show([at('at_scene', { sosAt: 5 })], { path: '/dispatches/j1/sos' })
    looked += 5_000
    const back = screen.getByRole('button', { name: 'Back to my job' })
    // The finger came down on another button, so there is no press on this one.
    fireEvent.pointerUp(back)
    fireEvent.click(back, { detail: 1 })
    expect(screen.getByRole('alert')).toHaveTextContent('The office has your SOS')
  })
})

describe('on a job', () => {
  it('hears another call on every page, until it is opened', () => {
    const jobsNow = [job({ id: 'j2', type: 'fire' }), at('on_the_way')]
    show(jobsNow)
    expect(screen.getByText('The start')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /another call fire/i })).toBeInTheDocument()
    expect(alarm.ring).toHaveBeenCalled()
  })

  it('shows what the caller wrote', () => {
    show([at('on_the_way')], JOB)
    expect(screen.getByText(/water is at the window/i)).toBeInTheDocument()
  })

  it('names the job when the last tap was about another one', () => {
    const waiting = [
      saved(
        { kind: 'finish', summary: 'Done' },
        { heldUntil: Date.now() + 9_000, dispatchId: 'j2' },
      ),
    ]
    const other = at('finished', { id: 'j2', type: 'fire', waiting })
    show([at('on_the_way'), other], JOB)
    expect(screen.getByText('Fire: Finished: Done')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: "I'm here" })).toBeNull()
  })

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

  it('takes back only the last tap', async () => {
    const heldUntil = Date.now() + 9_000
    const waiting = [
      saved({ kind: 'backup', reason: 'Ambulance' }, { id: 's1', at: 1, heldUntil }),
      saved({ kind: 'step', to: 'acknowledged' }, { id: 's2', at: 2, heldUntil }),
      saved({ kind: 'step', to: 'en_route' }, { id: 's3', at: 2, heldUntil }),
    ]
    show([at('on_the_way', { stage: 'said_yes', waiting })], JOB)
    await tap('Undo')
    expect(jobs.undo).toHaveBeenCalledWith(['s2', 's3'])
  })

  it('says plainly what the office does not have, and what it did not take', () => {
    const waiting = [saved({ kind: 'step', to: 'on_scene' }, { at: 1 })]
    const refused = [saved({ kind: 'backup', reason: 'Ambulance' }, { id: 's2', isRefused: true })]
    show([at('at_scene', { stage: 'on_the_way', waiting, refused })], JOB)
    expect(screen.getByText(/the office does not have it yet/i)).toBeInTheDocument()
    expect(screen.getByText(/the office did not get this/i)).toBeInTheDocument()
  })

  it('puts the newest message on the first line, before a step the office knows', () => {
    const waiting = [saved({ kind: 'backup', reason: 'Ambulance' }, { at: 1 })]
    show([at('at_scene', { waiting })], JOB)
    const [line] = screen.getAllByRole('status')
    expect(line).toHaveTextContent('Send more help: Ambulance: NOT sent yet')
  })

  it('shows there too that the office has the message', () => {
    show([at('at_scene', { backupAt: 9, backupWhat: 'Ambulance' })], JOB)
    const [line] = screen.getAllByRole('status')
    expect(line).toHaveTextContent(/^Send more help: Ambulance. Office knows/)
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
    holdTime()
    show([at('at_scene')], JOB)
    const button = screen.getByRole('button', { name: /^sos/i })
    fireEvent.pointerDown(button)
    vi.advanceTimersByTime(700)
    fireEvent.pointerUp(button)
    vi.advanceTimersByTime(5_000)
    expect(jobs.callForHelp).not.toHaveBeenCalled()
    // Not in silence: they may have meant it.
    expect(screen.getByText('Are you in danger?')).toBeInTheDocument()
    fireEvent.pointerDown(button)
    vi.advanceTimersByTime(1_600)
    vi.useRealTimers()
    expect(jobs.callForHelp).toHaveBeenCalledWith(expect.objectContaining({ id: 'j1' }))
  })

  it('goes out also when a wet finger slides off the button', () => {
    holdTime()
    show([at('at_scene')], JOB)
    const button = screen.getByRole('button', { name: /^sos/i })
    fireEvent.pointerDown(button)
    vi.advanceTimersByTime(500)
    fireEvent.pointerMove(button, { clientX: 300, clientY: -200 })
    fireEvent.pointerLeave(button)
    vi.advanceTimersByTime(1_100)
    vi.useRealTimers()
    expect(jobs.callForHelp).toHaveBeenCalled()
  })

  it('goes out also when news from the office takes the screen in the middle of it', () => {
    holdTime()
    const change = show([at('at_scene')], JOB)
    fireEvent.pointerDown(screen.getByRole('button', { name: /^sos/i }))
    vi.advanceTimersByTime(700)
    change({ open: [], ended: [at('called_off')] })
    expect(screen.getByText('Called off')).toBeInTheDocument()
    vi.advanceTimersByTime(900)
    vi.useRealTimers()
    expect(jobs.callForHelp).toHaveBeenCalledWith(expect.objectContaining({ id: 'j1' }))
  })

  it('goes on asking whether they are in danger when news comes', () => {
    const change = show([at('at_scene')], JOB)
    const button = screen.getByRole('button', { name: /^sos/i })
    fireEvent.pointerDown(button)
    change({ open: [], ended: [at('called_off')] })
    fireEvent.pointerUp(window)
    expect(screen.getByText('Are you in danger?')).toBeInTheDocument()
    change({ ended: [] })
    expect(screen.getByText('Are you in danger?')).toBeInTheDocument()
  })

  it('is on a second call too, for the job they are on, with a way back to it', () => {
    show([job({ id: 'j2' }), at('at_scene')], { path: '/dispatches/j2' })
    expect(screen.getByRole('button', { name: /^sos/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to my job' })).toHaveAttribute(
      'href',
      '/dispatches/j1',
    )
  })

  it('does not say "wait for their call" on a phone that cannot be called', () => {
    show([at('at_scene', { sosAt: 5 })], { path: '/dispatches/j1/sos', line: 'lost' })
    expect(screen.getByText(/They cannot call you/)).toBeInTheDocument()
    expect(screen.queryByText(/wait for their call/)).toBeNull()
    expect(screen.queryByText(/Nobody there has opened it/)).toBeNull()
  })

  it('asks when the phone takes the finger away', () => {
    show([at('at_scene')], JOB)
    const button = screen.getByRole('button', { name: /^sos/i })
    fireEvent.pointerDown(button)
    fireEvent.pointerCancel(button)
    expect(screen.getByText('Are you in danger?')).toBeInTheDocument()
  })

  it('is there when the place changes, when the job is off', () => {
    show([at('on_the_way', { news: { at: 9, what: ['place'] } })], JOB)
    expect(screen.getByRole('button', { name: /^sos/i })).toBeInTheDocument()
    cleanup()
    show([], { ended: [at('called_off')] })
    expect(screen.getByRole('button', { name: /^sos/i })).toBeInTheDocument()
  })

  it('works for a screen reader too, which cannot hold', async () => {
    show([at('at_scene')], JOB)
    screen.getByRole('button', { name: /^sos/i }).focus()
    await userEvent.keyboard('{Enter}')
    await tap('Yes, send SOS')
    expect(jobs.callForHelp).toHaveBeenCalledWith(expect.objectContaining({ id: 'j1' }))
  })

  it('never says it was sent before the office has it', () => {
    show([at('at_scene', { waiting: [saved({ kind: 'sos' })] })], { path: '/dispatches/j1/sos' })
    expect(screen.getByRole('alert')).toHaveTextContent(/^SOS NOT SENT/)
  })

  it('stays in sight on every other page, and nothing covers its own', () => {
    const inDanger = at('at_scene', { sosAt: 5, news: { at: 9, what: ['place'] } })
    show([inDanger], { path: '/dispatches/j1/sos' })
    expect(screen.getByRole('alert')).toHaveTextContent('The office has your SOS')
  })

  it('says when the office did not take it, and can send it again', async () => {
    const refused = [saved({ kind: 'sos' }, { isRefused: true })]
    show([at('at_scene', { refused })], { path: '/dispatches/j1/sos' })
    expect(screen.getByRole('alert')).toHaveTextContent('The office did NOT get your SOS')
    await tap('Send SOS again')
    expect(jobs.callForHelp).toHaveBeenCalled()
  })

  it('stays when the office calls the job off, on top of that news and on its own page', () => {
    const over = at('called_off', { sosAt: 5 })
    show([], { sos: [over], ended: [over] })
    expect(screen.getByText('Called off')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Nobody has opened your SOS yet' })).toBeInTheDocument()
  })

  it('opens also without an open job, and "I am safe" goes to the office in English', async () => {
    show([], { sos: [at('called_off', { sosAt: 5 })], path: '/dispatches/j1/sos' })
    expect(screen.getByRole('alert')).toHaveTextContent('The office has your SOS')
    await tap('I am safe now')
    expect(jobs.tell).not.toHaveBeenCalled()
    await tap('Yes, I am safe')
    expect(jobs.tell).toHaveBeenCalledWith('j1', [{ kind: 'say', text: 'I am safe now' }])
    expect(jobs.closeSos).not.toHaveBeenCalled()
  })

  it('can be sent again after "I am safe", and after the answer', async () => {
    const says = { text: 'I am safe now', at: 9 }
    show([at('at_scene', { sosAt: 5, says })], { path: '/dispatches/j1/sos' })
    await tap('I am in danger again')
    expect(jobs.callForHelp).toHaveBeenCalledTimes(1)
    cleanup()
    const answered = at('called_off', { sosAnsweredAt: 9, sosOutcome: 'help_there' })
    show([], { sos: [answered], path: '/dispatches/j1/sos' })
    expect(screen.getByText('They wrote down that help is with you.')).toBeInTheDocument()
    await tap('I am in danger again')
    expect(jobs.callForHelp).toHaveBeenCalledTimes(2)
  })

  it('says whether a person has opened it', () => {
    show([at('at_scene', { sosAt: 5 })], { path: '/dispatches/j1/sos' })
    expect(screen.getByText('Nobody there has opened it yet. Call them.')).toBeInTheDocument()
    cleanup()
    show([at('at_scene', { sosAt: 5, sosSeenAt: 6 })], { path: '/dispatches/j1/sos' })
    expect(screen.getByText(/^Somebody there opened it/)).toBeInTheDocument()
  })

  it('shows as a bar on the start page', () => {
    show([at('at_scene', { sosAt: 5 })])
    // It got there, but that is not help yet.
    expect(screen.getByRole('alert')).toHaveTextContent('Nobody has opened your SOS yet')
    expect(screen.getByText('The start')).toBeInTheDocument()
    cleanup()
    show([at('at_scene', { sosAt: 5, sosSeenAt: 6 })])
    expect(screen.getByRole('alert')).toHaveTextContent('Somebody has opened your SOS')
  })
})

describe('what the office changes', () => {
  it('does not say "stop" to a team that said yes to another job after that', async () => {
    const off = at('called_off', { id: 'j0', barangay: 'Barangay IV', changedAt: 50 })
    const fire = { type: 'fire', barangay: 'Barangay II', sentAt: 60, changedAt: 60 } as const
    const change = show([at('asked', fire)], { ended: [off], ...JOB })
    expect(screen.getByRole('button', { name: "I'm going" })).toBeInTheDocument()

    change({ open: [at('said_yes', fire)] })
    expect(screen.getByRole('button', { name: "I'm on my way" })).toBeInTheDocument()
    expect(screen.queryByText(/Stop if you are on the way/)).toBeNull()

    // The old news is not lost, it waits.
    await tap(/^Called off.*Barangay IV/)
    expect(screen.getByText(/Stop if you are on the way/)).toBeInTheDocument()
    await tap('OK, I know')
    expect(jobs.know).toHaveBeenCalledWith('j0')
  })

  it('names every job that is off, so that none can hide the one they are driving to', async () => {
    const flood = at('called_off', { id: 'j0', barangay: 'Barangay IV' })
    const change = show([], { ended: [flood] })
    alarm.keepBeeping.mockClear()
    change({ ended: [at('someone_else', { type: 'fire' }), flood] })
    expect(screen.getByRole('alert')).toHaveTextContent('2 jobs are off')
    expect(screen.getByText(/Fire, Bagasbas/)).toBeInTheDocument()
    expect(screen.getByText(/The office sent another team/)).toBeInTheDocument()
    expect(screen.getByText(/Flood, Barangay IV/)).toBeInTheDocument()
    expect(alarm.keepBeeping).toHaveBeenCalledTimes(1)

    await tap('OK, I know')
    expect(jobs.know.mock.calls).toEqual([['j1'], ['j0']])
  })

  it('puts old ones in one bar, and opens them on one page', async () => {
    const off = (id: string, barangay: string) => at('called_off', { id, barangay, changedAt: 50 })
    const old = [off('j0', 'Barangay IV'), off('j9', 'Lag-on')]
    const change = show([at('said_yes', { sentAt: 60 })], { ended: old, ...JOB })
    await tap('2 old jobs are off')
    expect(screen.getByText(/Barangay IV/)).toBeInTheDocument()
    expect(screen.getByText(/Lag-on/)).toBeInTheDocument()

    // They read the old ones, and now the job in hand is off: that must be heard and named.
    alarm.keepBeeping.mockClear()
    change({ open: [], ended: [at('called_off', { changedAt: 90 }), ...old] })
    expect(screen.getByRole('alert')).toHaveTextContent('3 jobs are off')
    expect(screen.getByText(/Bagasbas/)).toBeInTheDocument()
    expect(alarm.keepBeeping).toHaveBeenCalledTimes(1)

    // The next job is on screen again, though they were reading the old one before it.
    change({ open: [at('said_yes', { sentAt: 95 })], ended: old })
    expect(screen.getByRole('button', { name: "I'm on my way" })).toBeInTheDocument()
  })

  it('knows a yes to an older call too, before the office has it', () => {
    const off = at('called_off', { id: 'j0', changedAt: 50 })
    const yes = saved({ kind: 'accept' }, { at: 60 })
    show([job({ now: 'said_yes', sentAt: 40, changedAt: 40, waiting: [yes] })], {
      ended: [off],
      ...JOB,
    })
    expect(screen.queryByText(/Stop if you are on the way/)).toBeNull()
  })

  it('stops them when a job is off after their last yes', () => {
    const off = at('called_off', { id: 'j0', changedAt: 90 })
    show([at('said_yes', { sentAt: 60, changedAt: 70 })], { ended: [off], ...JOB })
    expect(screen.getByText(/Stop if you are on the way/)).toBeInTheDocument()
  })

  it('stops them until they say they know that the job is off', async () => {
    show([], { ended: [at('called_off')] })
    expect(screen.getByText(/not needed there any more/i)).toBeInTheDocument()
    await tap('OK, I know')
    expect(jobs.know).toHaveBeenCalledWith('j1')
  })

  it('shows what got there after the end, and what did not', () => {
    const says = { text: 'Road closed', at: 1, gotAt: 9 }
    const here = saved({ kind: 'step', to: 'on_scene' }, { isRefused: true })
    show([], { ended: [at('called_off', { says })], loose: [here] })
    expect(screen.getByText(/The office has this from you: “Road closed”/)).toBeInTheDocument()
    expect(screen.getByText('The office did not get this:')).toBeInTheDocument()
    expect(screen.getByText("I'm here")).toBeInTheDocument()
  })

  it('has the way to the new place, and says when the pin may be wrong', () => {
    const location = { lat: 14.1, lng: 122.9 }
    show([at('on_the_way', { location, pin: 'caller', news: { at: 9, what: ['place'] } })], JOB)
    expect(
      screen.getByRole('link', {
        name: 'Route to the new place. The pin may be wrong. Ask first.',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('The pin is the caller, not the people. Ask first.')).toBeVisible()
  })

  it('tells the office when they are at the new place already, or asks again after an undo', async () => {
    const news = { at: 9, what: ['place' as const] }
    const say = show([at('at_scene', { news })], JOB)
    await tap('I am there already')
    const there: Update[] = [
      { kind: 'seen', newsAt: 9 },
      { kind: 'say', text: 'We are at the new place' },
    ]
    expect(jobs.tell).toHaveBeenCalledWith('j1', there, { undoFor: 5_000 })
    const held = { at: 1, heldUntil: Date.now() + 60_000 }
    const waiting = there.map((update, i) => saved(update, { id: `s${String(i)}`, ...held }))
    say({ open: [at('at_scene', { news, waiting })] })
    await tap('Undo')
    expect(jobs.undo).toHaveBeenCalledWith(['s0', 's1'])
    say({ open: [at('at_scene', { news })] })
    expect(screen.getByRole('button', { name: "I'm going there" })).toBeInTheDocument()
  })

  it('does not take "I am there" about one place for the next one', async () => {
    const there: Update = { kind: 'say', text: 'We are at the new place' }
    const waiting = [saved(there, { heldUntil: Date.now() + 60_000 })]
    const news = { at: 9, what: ['place' as const] }
    const say = show([at('at_scene', { news, waiting })], JOB)
    await tap("I'm going there")
    expect(jobs.undo).toHaveBeenCalledWith(['s1'])
    // Too late to take it back: it got there, and is still about the place before.
    const says = { text: there.text, at: waiting[0]?.at ?? 0 }
    for (const more of [{ waiting }, { says }]) {
      say({ open: [at('at_scene', more)] })
      expect(screen.queryByRole('button', { name: "I'm done here" })).toBeNull()
    }
    expect(screen.getByRole('button', { name: "I'm here" })).toBeInTheDocument()
  })

  it('takes opening the way there for "I saw this" and "I\'m going there"', async () => {
    const news = { location: { lat: 14.1, lng: 122.9 }, news: { at: 9, what: ['place' as const] } }
    const say = show([at('at_scene', news)], JOB)
    looked += 1_000
    const stay = (event: Event) => {
      event.preventDefault()
    }
    window.addEventListener('click', stay, { once: true })
    await userEvent.click(screen.getByRole('link', { name: 'Route to the new place' }))
    expect(jobs.tell).toHaveBeenCalledWith(
      'j1',
      [
        { kind: 'seen', newsAt: 9 },
        { kind: 'say', text: 'We go to the new place' },
      ],
      {},
    )
    say({})
    expect(screen.queryByText('The place has changed')).toBeNull()
  })

  it('says on another call how bad it is', () => {
    const people = { trapped: true, injured: false }
    show([at('on_the_way'), job({ id: 'j2', people })], JOB)
    const call = screen.getByRole('link', { name: /another call/i })
    expect(call).toHaveTextContent(/^Another call: People are trapped/)
  })

  it('does not say "not needed" to somebody whose call for help came after the end', () => {
    show([], { ended: [at('called_off', { backupAt: 9, backupWhat: 'Ambulance' })] })
    expect(screen.getByText(/The office has your call for help: Ambulance/)).toBeInTheDocument()
    expect(screen.queryByText(/You are not needed/)).toBeNull()
  })

  it('shows a changed place once, and tells the office that it was seen', async () => {
    show([at('on_the_way', { news: { at: 9, what: ['place'] } })], JOB)
    expect(screen.getByRole('alert')).toHaveTextContent('The place has changed')
    await tap('I saw this')
    const seen = [{ kind: 'seen', newsAt: 9 }]
    expect(jobs.tell).toHaveBeenCalledWith('j1', seen, {})
  })

  it('lets them go to the new place when they stand at the old one', async () => {
    const change = show([at('at_scene', { news: { at: 9, what: ['place'] } })], JOB)
    await tap("I'm going there")
    const said = [
      { kind: 'seen', newsAt: 9 },
      { kind: 'say', text: 'We go to the new place' },
    ]
    expect(jobs.tell).toHaveBeenCalledWith('j1', said, {})
    // They are on the way again, so "done" is not what comes next.
    change({})
    await tap("I'm here")
    const there: Update = { kind: 'say', text: 'We are at the new place' }
    expect(jobs.tell).toHaveBeenLastCalledWith('j1', [there], { undoFor: 5_000 })
    // It can go out so fast that this phone never sees it waiting.
    const says = { text: 'We are at the new place', at: 20 }
    change({ open: [at('at_scene', { says })] })
    expect(screen.getByRole('button', { name: "I'm done here" })).toBeInTheDocument()
    change({ open: [at('at_scene', { says: { text: 'Road closed', at: 21 } })] })
    expect(screen.getByRole('button', { name: "I'm done here" })).toBeInTheDocument()
  })

  it('keeps the words they were typing when news covers them', async () => {
    const change = show([at('at_scene')], JOB)
    await tap('Tell the office')
    await tap('Something is different here')
    await tap('Something else…')
    await userEvent.type(screen.getByRole('textbox'), 'The bridge is')
    change({ open: [at('at_scene', { news: { at: 9, what: ['people'] } })] })
    await tap('I saw this')
    change({ open: [at('at_scene')] })
    await tap('Tell the office')
    await tap('Something is different here')
    expect(screen.getByRole('textbox')).toHaveValue('The bridge is')
  })

  it('says why a job opened from an alert is not here yet', () => {
    show([], { ...JOB, line: 'lost' })
    expect(screen.getByText('No signal for this job yet')).toBeInTheDocument()
  })
})

describe('a call for more help', () => {
  const asked = { backupAt: 10, backupWhat: 'Ambulance' }
  const help = (state: 'called' | 'coming' | 'cannot_come', at: number) => ({
    ...asked,
    help: { state, who: ['BFP'], at },
  })

  it('says who is coming, and does not say the same twice', () => {
    show([at('at_scene', help('coming', 20))], JOB)
    expect(screen.getByText('BFP: coming to help you')).toBeInTheDocument()
    expect(screen.queryByText('The office has this from you:')).toBeNull()
  })

  it('does not let them wait for a team that cannot come, or for nobody', () => {
    show([at('at_scene', help('cannot_come', 20))], JOB)
    expect(screen.getByText('BFP: cannot come. Call the office.')).toBeInTheDocument()
    cleanup()
    show([at('at_scene', { ...asked, handledAt: 20 })], JOB)
    expect(screen.getByText(/sends nobody else for now/)).toBeInTheDocument()
  })

  it('never takes the answer to the last call for one to this call', () => {
    show([at('at_scene', { ...help('coming', 5), handledAt: 6 })], JOB)
    expect(screen.queryByText(/coming to help you|sends nobody else/)).toBeNull()
    expect(screen.getByText('The office has this from you:')).toBeInTheDocument()
  })
})

describe('a question of the office to everybody', () => {
  const ID = 'c1'
  const now = Date.now()
  const asked = (kind: RollCallKind, more: object = {}, mine: Saved[] = []) => ({
    rollCall: toRollCall(
      {
        [rollCallField(kind)]: {
          ...{ id: ID, kind, words: '', office: 'Daet MDRRMO', at: now, ...more },
        },
      },
      mine,
      now,
    )!,
  })
  const said = (text: string) => [{ kind: 'here', callId: ID, text }] as Update[]
  const help = { answer: { text: 'I need help', at: now, gotAt: now } }

  it('opens by itself, and one tap answers it', async () => {
    show([], asked('come', { words: 'Bring your boots' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Daet MDRRMO asks everyone')
    expect(screen.getByRole('heading', { name: 'Can you come to work now?' })).toBeVisible()
    expect(screen.getByText('Bring your boots')).toBeVisible()
    await tap('In 15 minutes')
    expect(jobs.tell).toHaveBeenCalledWith('none', said('In 15 minutes'), { undoFor: 5_000 })
  })

  it('can wait, and opens again when the office rings again', async () => {
    const change = show([], asked('come'))
    await tap('Later')
    expect(screen.getByRole('heading', { name: 'The start' })).toBeVisible()
    change(asked('come', { rangAt: now + 1 }))
    expect(screen.getByRole('heading', { name: 'Can you come to work now?' })).toBeVisible()
    await tap('Later')
    await tap(/asks everyone/)
    expect(screen.getByRole('button', { name: 'In 15 minutes' })).toBeVisible()
  })

  it('sends a call for help at once, and then shows who to call', async () => {
    const change = show([], asked('safe'))
    await tap('I need help')
    expect(jobs.tell).toHaveBeenCalledWith('none', said('I need help'), { undoFor: 0 })
    const waiting = (at: number) => asked('safe', {}, [saved(said('I need help')[0]!, { at })])
    change(waiting(Date.now()))
    expect(screen.getByRole('alert')).toHaveTextContent('I need help: Sending…')
    change(waiting(Date.now() - 5_000))
    expect(screen.getByRole('alert')).toHaveTextContent('NOT SENT yet: you need help')
    expect(screen.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911')
    change(asked('safe', help))
    expect(screen.getByRole('alert')).toHaveTextContent('The office knows you need help')
    await tap('I am safe now')
    // A finger that hammers must not take back a call for help.
    expect(jobs.tell).toHaveBeenCalledTimes(1)
    await tap('Yes, I am safe')
    expect(jobs.tell).toHaveBeenLastCalledWith('none', said('I am safe'), { undoFor: 5_000 })
  })

  it('asks them whether the office has really reached them', async () => {
    const settled = { ...help, settledAt: now + 1, settledBy: 'BFP' }
    show([], asked('safe', settled))
    expect(screen.getByRole('alert')).toHaveTextContent(/^BFP says it has reached you, \d/)
    await tap('No, I still need help')
    expect(jobs.tell).toHaveBeenCalledWith('none', said('I need help'), { undoFor: 0 })
    // Where the thumb was calling the office, it still calls the office.
    const dock = screen.getByRole('link', { name: /^Call / }).parentElement
    expect(dock).toHaveClass(/dock/)
    await tap('Yes, they did')
    expect(screen.getByRole('heading', { name: 'The start' })).toBeVisible()
    // A slip can be taken back.
    expect(asked('safe', settled).rollCall.state).toBe('over')
    await tap(/BFP reached you/)
    await tap('No, I still need help')
    expect(jobs.tell).toHaveBeenCalledTimes(2)
  })

  it('lets them take back "I am safe"', async () => {
    show([], asked('safe', { answer: { text: 'I am safe', at: now, gotAt: now } }))
    expect(screen.getByRole('heading', { name: 'The start' })).toBeVisible()
    await tap(/You said: I am safe/)
    await tap('I need help')
    expect(jobs.tell).toHaveBeenCalledWith('none', said('I need help'), { undoFor: 0 })
    await tap('I am safe')
    expect(screen.getByRole('heading', { name: 'The start' })).toBeVisible()
  })

  it('lets them take it back also while another question waits', async () => {
    const one = { words: '', office: 'Daet MDRRMO', at: now }
    const safe = {
      ...one,
      id: ID,
      kind: 'safe',
      answer: { text: 'I am safe', at: now, gotAt: now },
    }
    const both = { safeCall: safe, comeCall: { ...one, id: 'c2', kind: 'come' } }
    show([], { rollCall: toRollCall(both, [], now)! })
    expect(screen.getByRole('heading', { name: 'Can you come to work now?' })).toBeVisible()
    await tap('Later')
    await tap(/You said: I am safe/)
    await tap('I need help')
    expect(jobs.tell).toHaveBeenCalledWith('none', said('I need help'), { undoFor: 0 })
  })

  it('is over once it was answered, or is old', () => {
    const come = { id: ID, kind: 'come', words: '', office: 'Daet MDRRMO', at: now }
    const word = said('In 15 minutes')[0]!
    expect(toRollCall({ comeCall: come }, [saved(word)], now)).toBeUndefined()
    expect(toRollCall({ comeCall: come }, [], now + 13 * 60 * 60_000)).toBeUndefined()
    const refused = saved(word, { isRefused: true })
    expect(toRollCall({ comeCall: come }, [refused], now)).toMatchObject({ state: 'asked' })
  })

  it('asks if they are safe first, and then the other question', () => {
    const one = { words: '', office: 'Daet MDRRMO', at: now }
    const both = {
      safeCall: { ...one, id: ID, kind: 'safe' },
      comeCall: { ...one, id: 'c2', kind: 'come' },
    }
    expect(toRollCall(both, [], now)?.kind).toBe('safe')
    expect(toRollCall(both, [saved(said('I am safe')[0]!)], now)?.kind).toBe('come')
    // Nothing stands before the question whether somebody has reached them.
    const reached = { ...both.safeCall, ...help, settledAt: now + 1 }
    const test = { rollCall: reached, comeCall: both.safeCall }
    expect(toRollCall(test, [], now)?.state).toBe('reached')
    // Their question is gone, and the call for help is not.
    const cry = saved({ kind: 'here', callId: 'gone', text: 'I need help' })
    expect(toRollCall(both, [cry], now)).toMatchObject({ kind: 'safe', state: 'help' })
  })

  it('makes way for a call, and for the job they are on', () => {
    show([job()], asked('tell', { words: 'The river is rising' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Can you go?')
    expect(screen.queryByText('The river is rising')).toBeNull()
    cleanup()
    show([at('on_the_way')], { ...JOB, ...asked('safe', help) })
    expect(screen.getByRole('button', { name: /The office knows you need help/ })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Call 911' })).toBeNull()
  })
})

describe('a question of the office to somebody who is free', () => {
  const ask = (more: object = {}): AskNow =>
    toAsk({
      ...{ id: 'a1', kind: 'yes_no', words: 'Is the road open?', at: 1 },
      about: {
        ...{ reportType: 'flood', barangayId: 'Bagasbas', municipalityLabel: 'Daet' },
        location: { lat: 14.1, lng: 122.9 },
      },
      ...more,
    })!
  const answered = (text: string, more = {}) => [
    { kind: 'answer', askId: 'a1', words: 'Is the road open?', text, ...more },
  ]

  it('is a bar on top, and never takes the page away from them', async () => {
    show([], { ask: ask() })
    expect(screen.getByRole('heading', { name: 'The start' })).toBeInTheDocument()
    await tap(/The office asks you/)
    expect(screen.getByRole('heading', { name: 'Is the road open?' })).toBeInTheDocument()
    expect(screen.getByText('Bagasbas, Daet')).toBeInTheDocument()
    // Free is not sent: nothing here may lead them into it.
    expect(screen.getByText('You are NOT being sent.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Route/ })).toBeNull()
    await tap('No')
    expect(jobs.tell).toHaveBeenCalledWith('none', answered('No'), { undoFor: 5_000 })
    expect(screen.getByRole('heading', { name: 'The start' })).toBeInTheDocument()
  })

  it('can wait', async () => {
    show([], { ask: ask() })
    await tap(/The office asks you/)
    await tap('Later')
    expect(screen.getByRole('button', { name: /The office asks you/ })).toBeInTheDocument()
  })

  it('makes way for a call', async () => {
    const change = show([], { ask: ask() })
    await tap(/The office asks you/)
    change({ open: [job()] })
    expect(screen.getByRole('alert')).toHaveTextContent('Can you go?')
    expect(screen.queryByText('Is the road open?')).toBeNull()
  })

  it('takes a photo for an answer', async () => {
    show([], { ask: ask({ kind: 'photo' }) })
    await tap(/The office asks you/)
    const photo = new File(['x'], 'x.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByTestId('photo'), { target: { files: [photo] } })
    expect(jobs.tell).toHaveBeenCalledWith('none', answered('A photo', { photoUploadId: 'p1' }), {
      undoFor: 5_000,
    })
  })

  it('without being asked they can show the office a photo', async () => {
    show([at('at_scene')], JOB)
    await tap('Tell the office')
    const photo = new File(['x'], 'x.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByTestId('photo'), { target: { files: [photo] } })
    const shown = [{ kind: 'photo', photoUploadId: 'p1' }]
    expect(jobs.tell).toHaveBeenCalledWith('j1', shown, { undoFor: 5_000 })
  })
})
