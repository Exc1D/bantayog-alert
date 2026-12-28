import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Watch } from '../data/job'

const showTo = vi.hoisted(() => vi.fn())
vi.mock('./connection', () => ({ showTo }))
const record = vi.hoisted(() => vi.fn())
vi.mock('./recorder', () => ({ record }))
const { createEye } = await import('./eye')

const watch = (id: string): Watch => ({ id, offer: `offer ${id}`, iceServers: [] })
/** By watch: the office closes that page. */
let gone: Record<string, () => void> = {}
let camera: { stop: ReturnType<typeof vi.fn>; ended: () => void }
const getUserMedia = vi.fn()
const stopRecording = vi.fn()
const reply = vi.fn(() => Promise.resolve())
const onChange = vi.fn()
const seen = () => onChange.mock.lastCall?.[0] as object
const settle = () => vi.advanceTimersByTimeAsync(10)
const make = () => createEye({ uid: 'u', what: 'Flood, Bagasbas', reply, onChange })

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  gone = {}
  getUserMedia.mockImplementation(() => {
    const stop = vi.fn()
    camera = { stop, ended: () => undefined }
    const track = {
      stop,
      addEventListener: (_: string, ended: () => void) => {
        camera.ended = ended
      },
    }
    return Promise.resolve({ getTracks: () => [track], getVideoTracks: () => [track] })
  })
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  record.mockReturnValue(stopRecording)
  showTo.mockImplementation(({ id }: Watch, _stream: unknown, onGone: () => void) => {
    gone[id] = onGone
    return Promise.resolve({ answer: `answer ${id}`, hangUp: onGone })
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('opens the camera only when somebody looks, and keeps on the phone what they see', async () => {
  const eye = make()
  await settle()
  expect(getUserMedia).not.toHaveBeenCalled()
  eye.look([watch('a')])
  // The same page is still on the list when the job changes.
  eye.look([watch('a')])
  await settle()
  expect(reply.mock.calls).toEqual([['a', { answer: 'answer a' }]])
  expect(record).toHaveBeenCalledOnce()
  expect(seen()).toEqual({ viewers: 1, isKept: true, isBlocked: false })
})

it('waits a moment for an office that lost the picture, and then closes the camera', async () => {
  const eye = make()
  eye.look([watch('a')])
  await settle()
  gone.a?.()
  await vi.advanceTimersByTimeAsync(5_000)
  eye.look([watch('b')])
  await settle()
  // One video, not two halves.
  expect(getUserMedia).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(30_000)
  expect(camera.stop).not.toHaveBeenCalled()
  gone.b?.()
  await vi.advanceTimersByTimeAsync(16_000)
  expect(camera.stop).toHaveBeenCalled()
  expect(stopRecording).toHaveBeenCalledOnce()
  expect(seen()).toEqual({ viewers: 0, isKept: false, isBlocked: false })
})

it('has room for two, and says so to a third', async () => {
  const eye = make()
  eye.look([watch('a'), watch('b')])
  await settle()
  eye.look([watch('c')])
  await settle()
  expect(reply).toHaveBeenLastCalledWith('c', { refused: 'busy' })
})

it('says when it cannot, and works again after a phone call took the camera', async () => {
  const eye = make()
  getUserMedia.mockRejectedValueOnce(new Error('in use'))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  eye.look([watch('a')])
  await settle()
  expect(reply).toHaveBeenLastCalledWith('a', { refused: 'cannot' })
  expect(seen()).toMatchObject({ isBlocked: true })
  eye.look([watch('b')])
  await settle()
  expect(seen()).toMatchObject({ viewers: 1, isBlocked: false })
  camera.ended()
  expect(seen()).toMatchObject({ viewers: 0, isKept: false })
  eye.look([watch('c')])
  await settle()
  expect(seen()).toMatchObject({ viewers: 1 })
})

it('shows nothing any more when the job is over', async () => {
  const eye = make()
  eye.look([watch('a')])
  await settle()
  eye.stop()
  await settle()
  expect(camera.stop).toHaveBeenCalled()
  expect(stopRecording).toHaveBeenCalledOnce()
})
