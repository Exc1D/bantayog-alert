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
  ...{ NOBODY: { viewers: 0, isKept: false, isBlocked: false } },
  ...{ openCamera: eye.openCamera, closeCamera: eye.closeCamera },
  createEye: ({ onChange }: { onChange: (seen: object) => void }) => {
    eye.show = onChange
    return { look: eye.look, stop: eye.stop }
  },
}))
const jobs = vi.hoisted(() => ({ open: [] as unknown[], sos: [] as unknown[], tell: vi.fn() }))
vi.mock('../data/Jobs', () => ({ useJobs: () => ({ uid: 'u', ...jobs }) }))
vi.mock('../job/SosButton', () => ({ SosButton: () => <button type="button">SOS</button> }))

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
const Page = () =>
  useCameraScreen() ?? (
    <>
      <CameraBar />
      <CameraWasLow />
      <Start />
    </>
  )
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
const HOLD = /Hold here to open the screen/
const told = (on: boolean) => ['j1', [{ kind: 'camera', on }]]

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  jobs.sos = []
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
  fireEvent.pointerDown(dark)
  await wait(300)
  fireEvent.pointerUp(dark)
  await wait(2_000)
  expect(dark).toBeInTheDocument()
  fireEvent.pointerDown(dark)
  await wait(900)
  expect(screen.queryByRole('button', { name: HOLD })).toBeNull()
  expect(screen.getByText('Camera on. Nobody is looking')).toBeInTheDocument()
})

it('lights up for another call and for an SOS', async () => {
  const change = show({ isCameraOn: true })
  await wait(60_000)
  change({ isCameraOn: true }, { calls: [job({ id: 'j2', now: 'asked', stage: 'asked' })] })
  expect(screen.queryByRole('button', { name: HOLD })).toBeNull()
  change({ isCameraOn: true }, { sos: [job()] })
  expect(screen.queryByRole('button', { name: HOLD })).toBeNull()
})

it('says it once when somebody looks, not again when the picture was gone for a moment', async () => {
  show({ isCameraOn: true })
  const look = (viewers: number) => {
    act(() => {
      eye.show({ viewers, isKept: true, isBlocked: false })
    })
  }
  look(1)
  expect(screen.getByText('The office sees and hears you')).toBeInTheDocument()
  look(0)
  await wait(5_000)
  look(1)
  expect(alarm.lookedAt).toHaveBeenCalledOnce()
  look(0)
  await wait(120_000)
  look(1)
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
