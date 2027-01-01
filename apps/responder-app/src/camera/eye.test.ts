import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Watch } from '../data/job'
import type { Hears } from './connection'

const showTo = vi.hoisted(() => vi.fn())
vi.mock('./connection', () => ({ showTo }))
const record = vi.hoisted(() => vi.fn())
vi.mock('./recorder', () => ({ record }))
const { createEye } = await import('./eye')

const watch = (id: string): Watch => ({ id, offer: `offer ${id}`, iceServers: [] })
/** By watch: the office closes that page. */
let gone: Record<string, (isLost?: boolean) => void> = {}
let live: Record<string, (isLive: boolean) => void> = {}
let camera: { stop: ReturnType<typeof vi.fn>; ended: () => void }
const getUserMedia = vi.fn()
const stopRecording = vi.fn()
const reply = vi.fn<Parameters<typeof createEye>[0]['reply']>()
const onChange = vi.fn()
const seen = () => onChange.mock.lastCall?.[0] as object
const settle = () => vi.advanceTimersByTimeAsync(10)
const make = () => createEye({ uid: 'u', what: 'Flood, Bagasbas', reply, onChange })

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  gone = {}
  live = {}
  reply.mockResolvedValue('told')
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
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia }, onLine: true })
  record.mockReturnValue(stopRecording)
  showTo.mockImplementation(({ id }: Watch, _stream: unknown, { onLive, onGone }: Hears) => {
    gone[id] = (isLost = false) => {
      onGone(isLost)
    }
    live[id] = onLive
    return Promise.resolve({ answer: `answer ${id}`, hangUp: gone[id] })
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
  // They asked, and nothing gets there yet.
  expect(record).not.toHaveBeenCalled()
  expect(seen()).toEqual({ look: 'coming', isKept: false, isBlocked: false })
  live.a?.(true)
  expect(record).toHaveBeenCalledOnce()
  expect(seen()).toEqual({ look: 'live', isKept: true, isBlocked: false })
})

it('never says that they see it when no picture gets there', async () => {
  const eye = make()
  eye.look([watch('a')])
  await settle()
  gone.a?.(true)
  expect(seen()).toMatchObject({ look: 'lost' })
  // The page tries again. That is not a picture either.
  eye.look([watch('b')])
  await settle()
  expect(seen()).toMatchObject({ look: 'lost' })
  live.b?.(true)
  expect(seen()).toMatchObject({ look: 'live' })
  live.b?.(false)
  expect(seen()).toMatchObject({ look: 'lost' })
  live.b?.(true)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia }, onLine: false })
  window.dispatchEvent(new Event('offline'))
  expect(seen()).toMatchObject({ look: 'lost' })
  // Whoever closes the page has not lost anything.
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia }, onLine: true })
  gone.b?.()
  expect(seen()).toMatchObject({ look: 'none' })
})

it('believes nobody who asked a while ago', async () => {
  reply.mockResolvedValue('gone')
  const eye = make()
  eye.look([watch('a')])
  await settle()
  expect(onChange).not.toHaveBeenCalledWith(expect.objectContaining({ look: 'coming' }))
  expect(seen()).toMatchObject({ look: 'none' })
  await vi.advanceTimersByTimeAsync(16_000)
  expect(camera.stop).toHaveBeenCalled()
})

it('waits a moment for an office that lost the picture, and then closes the camera', async () => {
  const eye = make()
  eye.look([watch('a')])
  await settle()
  live.a?.(true)
  gone.a?.()
  await vi.advanceTimersByTimeAsync(5_000)
  eye.look([watch('b')])
  await settle()
  live.b?.(true)
  // One video, not two halves.
  expect(getUserMedia).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(30_000)
  expect(camera.stop).not.toHaveBeenCalled()
  gone.b?.()
  await vi.advanceTimersByTimeAsync(16_000)
  expect(camera.stop).toHaveBeenCalled()
  expect(stopRecording).toHaveBeenCalledOnce()
  expect(seen()).toEqual({ look: 'none', isKept: false, isBlocked: false })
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
  expect(seen()).toMatchObject({ look: 'coming', isBlocked: false })
  camera.ended()
  expect(seen()).toMatchObject({ look: 'none', isKept: false })
  eye.look([watch('c')])
  await settle()
  expect(seen()).toMatchObject({ look: 'coming' })
})

it('shows nothing any more when the job is over', async () => {
  const eye = make()
  eye.look([watch('a')])
  await settle()
  live.a?.(true)
  eye.stop()
  await settle()
  expect(camera.stop).toHaveBeenCalled()
  expect(stopRecording).toHaveBeenCalledOnce()
})
