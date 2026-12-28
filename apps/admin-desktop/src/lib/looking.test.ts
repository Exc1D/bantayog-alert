import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { startLooking } from './looking'

class Peer extends EventTarget {
  static all: Peer[] = []
  connectionState = 'new'
  signalingState = 'stable'
  iceGatheringState = 'complete'
  localDescription = { sdp: 'offer' }
  addTransceiver = vi.fn()
  channel = new EventTarget()
  createDataChannel = () => this.channel
  close = vi.fn()
  createOffer = () => Promise.resolve({})
  constructor() {
    super()
    Peer.all.push(this)
  }
  setLocalDescription = () => {
    this.signalingState = 'have-local-offer'
    return Promise.resolve()
  }
  setRemoteDescription = vi.fn(() => {
    this.signalingState = 'stable'
    return Promise.resolve()
  })
  become(state: string) {
    this.connectionState = state
    this.dispatchEvent(new Event('connectionstatechange'))
  }
}

const ask = vi.fn<Parameters<typeof startLooking>[0]['ask']>()
const onState = vi.fn()
const state = () => onState.mock.lastCall?.[0] as string
const start = () => startLooking({ ask, onState, onPicture: vi.fn() })
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const lastId = () => ask.mock.lastCall?.[0] ?? ''
const peer = () => Peer.all.at(-1)!

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  ask.mockResolvedValue({ iceServers: [] })
  Peer.all = []
  vi.stubGlobal('RTCPeerConnection', Peer)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('asks for the way, then for the picture, and shows it', async () => {
  const looking = start()
  await wait(1)
  expect(ask.mock.calls).toEqual([[lastId()], [lastId(), 'offer']])
  looking.hear({ [lastId()]: { answer: 'answer' } })
  // The job changes while the answer is still on it.
  looking.hear({ [lastId()]: { answer: 'answer' } })
  expect(peer().setRemoteDescription).toHaveBeenCalledExactlyOnceWith({
    ...{ type: 'answer', sdp: 'answer' },
  })
  peer().become('connected')
  await wait(60_000)
  expect(state()).toBe('live')
  expect(Peer.all).toHaveLength(1)
})

it('says soon that the phone does not answer, keeps trying, and says when it stops', async () => {
  start()
  await wait(13_000)
  expect(state()).toBe('silent')
  await wait(4 * 60_000)
  const before = Peer.all.length
  // A phone that is back finds a question that is not old.
  await wait(25_000)
  expect(Peer.all.length).toBeGreaterThan(before)
  expect(state()).toBe('silent')
  await wait(60 * 60_000)
  expect(state()).toBe('stopped')
  expect(Peer.all).toHaveLength(80)
})

it('gets a lost picture back, but not for a bump in the road', async () => {
  const looking = start()
  await wait(1)
  looking.hear({ [lastId()]: { answer: 'answer' } })
  peer().become('connected')
  peer().become('disconnected')
  expect(state()).toBe('lost')
  await wait(1_000)
  peer().become('connected')
  await wait(10_000)
  expect(state()).toBe('live')
  peer().become('disconnected')
  await wait(7_000)
  expect(Peer.all).toHaveLength(2)
})

it('says why there is no picture', async () => {
  const looking = start()
  await wait(1)
  looking.hear({ [lastId()]: { refused: 'busy' } })
  expect(state()).toBe('busy')
  await wait(60_000)
  expect(Peer.all).toHaveLength(1)

  const other = start()
  await wait(1)
  other.hear({ [lastId()]: { answer: 'answer' } })
  await wait(16_000)
  expect(state()).toBe('blocked')
})

it('stops when nobody looks any more', async () => {
  const looking = start()
  await wait(1)
  looking.stop()
  expect(peer().close).toHaveBeenCalled()
  await wait(60_000)
  expect(Peer.all).toHaveLength(1)
})
