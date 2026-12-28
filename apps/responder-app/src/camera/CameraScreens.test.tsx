import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { JobNow } from '../data/job'

vi.mock('../app/firebase', () => ({ functions: {} }))
vi.mock('./videos', () => ({ dropOldVideos: () => Promise.resolve() }))
const awake = vi.hoisted(() => ({
  keepAwake: vi.fn(() => Promise.resolve()),
  allowSleep: vi.fn(() => Promise.resolve()),
}))
vi.mock('@capacitor-community/keep-awake', () => ({ KeepAwake: awake }))
const battery = vi.hoisted(() => ({ getBatteryPercentage: vi.fn() }))
vi.mock('../services/telemetry-client', () => battery)
const alarm = vi.hoisted(() => ({ lookedAt: vi.fn(), keepBeeping: vi.fn(), tick: vi.fn() }))
vi.mock('../lib/alarm', () => alarm)
vi.mock('../lib/language', async (original) => {
  const language = await original<typeof import('../lib/language')>()
  language.setLanguage('en')
  return language
})
const eye = vi.hoisted(() => ({
  ...{ look: vi.fn(), stop: vi.fn(), openCamera: vi.fn(), closeCamera: vi.fn() },
  show: undefined as unknown as (seen: object) => void,
}))
vi.mock('./eye', () => ({
  ...{ NOBODY: { look: 'none', isKept: false, isBlocked: false } },
  NOT_ALLOWED: 'Allow both',
  ...{ openCamera: eye.openCamera, closeCamera: eye.closeCamera },
  createEye: ({ onChange }: { onChange: (seen: object) => void }) => {
    eye.show = onChange
    return { look: eye.look, stop: eye.stop }
  },
}))
const jobs = vi.hoisted(() => ({
  ended: [],
  open: [] as unknown[],
  sos: [] as unknown[],
  tell: vi.fn(),
}))
vi.mock('../data/Jobs', () => ({ useJobs: () => ({ uid: 'u', ...jobs }) }))
vi.mock('../job/SosHold', () => ({ useSosHold: () => ({ isHeld: false }) }))
vi.mock('../job/SosButton', async (original) => ({
  ...(await original<object>()),
  SosButton: () => <button type="button">SOS</button>,
}))

const { CameraProvider, useCamera } = await import('./Camera')
const { CameraBar, CameraWasLow, useCameraScreen } = await import('./CameraScreens')

const job = (more: Partial<JobNow> = {}): JobNow => ({
  ...{ id: 'j1', reportId: 'r1', status: 'on_scene', stage: 'at_scene', now: 'at_scene' },
  ...{ type: 'flood', severity: 'high', town: 'Daet', townId: 'daet', barangay: 'Bagasbas' },
  ...{ landmark: '', pin: 'exact', sentAt: 1, changedAt: 1, answerBy: 0 },
  ...{ waiting: [], refused: [], isCameraOn: false },
  ...more,
})
const Start = () => {
  const { aim } = useCamera()
  return (
    <button
      type="button"
      onClick={() => {
        aim('j1')
      }}
    >
      Camera
    </button>
  )
}
let isCovered = false
const answer = vi.fn()
function Page() {
  const { whole, lock } = useCameraScreen(isCovered)
  if (whole) return whole
  return (
    <>
      <CameraBar isShort={false} />
      <CameraWasLow />
      <Start />
      <button type="button" onClick={answer}>
        I am going
      </button>
      {lock}
    </>
  )
}
const app = () => (
  <CameraProvider>
    <Page />
  </CameraProvider>
)
function show(more: Partial<JobNow> = {}) {
  jobs.open = [job(more)]
  const { rerender } = render(app())
  return (next: Partial<JobNow>, other: { sos?: unknown[]; calls?: JobNow[] } = {}) => {
    jobs.open = [job(next), ...(other.calls ?? [])]
    jobs.sos = other.sos ?? []
    rerender(app())
  }
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const isLocked = () => document.querySelector('dialog[open]') !== null
const HOLD = /hold with one fingertip, then slide up|Now slide up/i
const FINGER = { isPrimary: true, width: 40, height: 40 }
const told = (on: boolean) => ['j1', [{ kind: 'camera', on }]]

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  jobs.sos = []
  isCovered = false
  battery.getBatteryPercentage.mockResolvedValue(80)
  eye.openCamera.mockResolvedValue(new MediaStream())
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('takes one tap: it is on, they put it on their chest, and the screen goes dark', async () => {
  const change = show()
  fireEvent.click(screen.getByRole('button', { name: 'Camera' }))
  await wait(1)
  expect(jobs.tell.mock.calls).toEqual([told(true)])
  expect(screen.getByText('Put the phone on your chest')).toBeInTheDocument()
  change({ isCameraOn: true })
  await wait(8_000)
  expect(screen.getByRole('button', { name: HOLD })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'SOS' })).toBeInTheDocument()
  expect(awake.keepAwake).toHaveBeenCalled()
})

it('tells the office nothing when the phone does not give the camera', async () => {
  eye.openCamera.mockRejectedValue(new Error('denied'))
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  show()
  fireEvent.click(screen.getByRole('button', { name: 'Camera' }))
  await wait(1)
  expect(screen.getByRole('alert')).toHaveTextContent('Allow both')
  expect(jobs.tell).not.toHaveBeenCalled()
})

it('is not opened by a wet shirt: a tap does nothing, a hold does', async () => {
  show({ isCameraOn: true })
  await wait(60_000)
  const dark = screen.getByRole('button', { name: HOLD })
  const slide = async (touch: object, ms: number) => {
    fireEvent.pointerDown(dark, { ...FINGER, clientY: 400, ...touch })
    await wait(ms)
    fireEvent.pointerMove(dark, { ...FINGER, clientY: 300 })
  }
  await slide({}, 100)
  fireEvent.pointerUp(dark)
  // A body against the screen is wide, or touches it twice.
  await slide({ width: 200 }, 900)
  fireEvent.pointerUp(dark)
  fireEvent.pointerDown(dark, { ...FINGER, clientY: 400 })
  await slide({ isPrimary: false }, 900)
  fireEvent.pointerUp(dark)
  expect(dark).toBeInTheDocument()
  await slide({}, 600)
  expect(screen.queryByRole('button', { name: HOLD })).toBeNull()
  expect(screen.getByText('Camera on. Nobody is looking')).toBeInTheDocument()
})

it('shows a call and an SOS, and keeps them locked until they slide', async () => {
  const change = show({ isCameraOn: true })
  await wait(60_000)
  expect(isLocked()).toBe(true)
  change({ isCameraOn: true }, { calls: [job({ id: 'j2', now: 'asked', stage: 'asked' })] })
  // It lies over the buttons, so the shirt presses nothing.
  expect(screen.getByRole('button', { name: 'I am going' })).toBeInTheDocument()
  expect(isLocked()).toBe(true)
  expect(screen.getByRole('button', { name: 'SOS' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: HOLD }), { detail: 0 })
  expect(isLocked()).toBe(false)
  // They have said yes, and read now where it is. It goes dark again by itself.
  change({ isCameraOn: true }, { calls: [job({ id: 'j2', now: 'said_yes' })] })
  await wait(50_000)
  expect(isLocked()).toBe(false)
  await wait(11_000)
  expect(isLocked()).toBe(true)
  // Two loose touches must not say "I am safe now".
  change({ isCameraOn: true }, { sos: [job({ sosAt: 5 })] })
  expect(isLocked()).toBe(true)
  expect(screen.queryByRole('button', { name: 'SOS' })).toBeNull()
  // Once it was answered they can be in danger again.
  change({ isCameraOn: true }, { sos: [job({ sosAnsweredAt: 9 })] })
  expect(screen.getByRole('button', { name: 'SOS' })).toBeInTheDocument()
})

it('stays locked when the camera goes off by itself: the phone is still on their chest', async () => {
  const change = show({ isCameraOn: true })
  await wait(60_000)
  battery.getBatteryPercentage.mockResolvedValue(19)
  await wait(60_000)
  expect(jobs.tell.mock.calls).toEqual([told(false)])
  change({})
  expect(isLocked()).toBe(true)
  expect(screen.getByText(/What is left of the battery/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: HOLD }), { detail: 0 })
  expect(isLocked()).toBe(false)
})

it('lets no body press a button while the camera is on', async () => {
  const change = show({ isCameraOn: true })
  await wait(1)
  const press = (touch: object) => {
    const button = screen.getByRole('button', { name: 'I am going' })
    fireEvent.pointerDown(button, touch)
    fireEvent.click(button, { detail: 1 })
  }
  press({ width: 200, height: 60 })
  expect(answer).not.toHaveBeenCalled()
  expect(screen.getByText('Use one fingertip')).toBeInTheDocument()
  press({ width: 40, height: 40 })
  expect(answer).toHaveBeenCalledOnce()
  change({})
  press({ width: 200, height: 60 })
  expect(answer).toHaveBeenCalledTimes(2)
})

it('never keeps a call away, not even while they point the camera', async () => {
  const change = show()
  fireEvent.click(screen.getByRole('button', { name: 'Camera' }))
  await wait(1)
  expect(screen.getByRole('button', { name: 'SOS' })).toBeInTheDocument()
  change({}, { calls: [job({ id: 'j2', now: 'asked', stage: 'asked' })] })
  expect(screen.queryByText('Put the phone on your chest')).toBeNull()
  change({})
  expect(screen.queryByText('Put the phone on your chest')).toBeNull()
})

it('is one camera: off for one job is off for all, and on moves it', async () => {
  jobs.open = [job({ isCameraOn: true }), job({ id: 'j2', isCameraOn: true })]
  render(app())
  await wait(1_000)
  fireEvent.click(screen.getByRole('button', { name: 'Turn off' }), { detail: 0 })
  expect(jobs.tell.mock.calls).toEqual([told(false), ['j2', [{ kind: 'camera', on: false }]]])
  cleanup()
  jobs.tell.mockClear()
  jobs.open = [job(), job({ id: 'j2', isCameraOn: true })]
  render(app())
  fireEvent.click(screen.getByRole('button', { name: 'Camera' }))
  await wait(1)
  expect(jobs.tell.mock.calls).toEqual([['j2', [{ kind: 'camera', on: false }]], told(true)])
})

it('says it once when somebody looks, not again when the picture was gone for a moment', async () => {
  show({ isCameraOn: true })
  const look = (now: string) => {
    act(() => {
      eye.show({ look: now, isKept: true, isBlocked: false })
    })
  }
  look('coming')
  expect(alarm.lookedAt).not.toHaveBeenCalled()
  look('live')
  expect(screen.getByText('The office sees and hears you')).toBeInTheDocument()
  look('none')
  await wait(5_000)
  look('live')
  expect(alarm.lookedAt).toHaveBeenCalledOnce()
  look('none')
  await wait(120_000)
  look('live')
  expect(alarm.lookedAt).toHaveBeenCalledTimes(2)
})

it('keeps the last of the battery for calls and an SOS', async () => {
  battery.getBatteryPercentage.mockResolvedValue(28)
  const change = show({ isCameraOn: true })
  await wait(1)
  expect(screen.getByText(/Battery 28%/)).toBeInTheDocument()
  battery.getBatteryPercentage.mockResolvedValue(20)
  await wait(60_000)
  expect(jobs.tell.mock.calls).toEqual([told(false)])
  expect(alarm.keepBeeping).toHaveBeenCalledWith(1)
  change({})
  expect(screen.getByText(/What is left of the battery/)).toBeInTheDocument()
})

it('is off with one tap', async () => {
  show({ isCameraOn: true })
  await wait(1_000)
  const off = screen.getByRole('button', { name: 'Turn off' })
  fireEvent.click(off, { detail: 0 })
  expect(jobs.tell.mock.calls).toEqual([told(false)])
})
