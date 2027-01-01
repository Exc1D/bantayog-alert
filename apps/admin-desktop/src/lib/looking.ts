import type { WatchAnswer } from './incidents'

/** Every address the two could reach each other by. A slow server must not hold it up. */
const GATHER_MS = 2_000
/** Their phone answers in two or three seconds, also on a slow line. */
const ANSWER_MS = 12_000
/** After its answer the picture comes at once, or a network does not let it through. */
const PICTURE_MS = 15_000
/** A dead spot on the road. Longer than that, and it needs a new connection. */
const LOST_MS = 4_000
const AGAIN_MS = 2_000
/** A phone that was gone for two minutes. It is asked less often, and still found soon. */
const MANY_TRIES = 10
const LATER_MS = 10_000
/** Half an hour or so. A page that somebody forgot must not ask all night. */
const TRIES = 80

export type LookState =
  | 'finding'
  | 'live'
  /** It was there, and we are getting it back. */
  | 'lost'
  /** No answer: no signal, or the app is closed. */
  | 'silent'
  /** The phone answered, and no picture came. */
  | 'blocked'
  /** It has tried for long enough. */
  | 'stopped'
  /** Two others are looking already. */
  | 'busy'
  /** The phone does not give its camera. */
  | 'cannot'

interface Options {
  /** Asks the server: first without an offer, for the way there, and then with it. */
  ask: (watchId: string, offer?: string) => Promise<{ iceServers: RTCIceServer[] }>
  onState: (state: LookState) => void
  onPicture: (stream: MediaStream) => void
}

function gathered(peer: RTCPeerConnection): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      if (peer.iceGatheringState === 'complete') resolve()
    }
    peer.addEventListener('icegatheringstatechange', done)
    setTimeout(resolve, GATHER_MS)
    done()
  })
}

/** The picture and the voice from one phone. It gets them back by itself when they are lost. */
export function startLooking({ ask, onState, onPicture }: Options) {
  let peer: RTCPeerConnection | undefined
  let watchId = ''
  let timer: ReturnType<typeof setTimeout> | undefined
  let tries = 0
  let isOver = false

  const after = (ms: number, next: () => void) => {
    clearTimeout(timer)
    timer = setTimeout(next, ms)
  }
  function give(state: LookState) {
    clearTimeout(timer)
    peer?.close()
    onState(state)
  }
  function again(state: LookState) {
    if (isOver) return
    // They have to know it now, to use the radio. It may still come back by itself.
    give(tries < TRIES ? state : 'stopped')
    if (tries >= TRIES) return
    after(tries < MANY_TRIES ? AGAIN_MS : LATER_MS, () => void start())
  }

  function lose() {
    onState('lost')
    after(LOST_MS, () => {
      again('silent')
    })
  }

  function follow(current: RTCPeerConnection) {
    current.addEventListener('track', ({ streams: [stream] }) => {
      if (stream) onPicture(stream)
    })
    current.addEventListener('connectionstatechange', () => {
      if (current !== peer || isOver) return
      const { connectionState: state } = current
      if (state === 'connected') {
        clearTimeout(timer)
        tries = 0
        onState('live')
      } else if (state === 'disconnected') lose()
      else if (state === 'failed') again('blocked')
    })
  }

  async function start(): Promise<void> {
    tries += 1
    const id = crypto.randomUUID()
    watchId = id
    try {
      const { iceServers } = await ask(id)
      if (isOver || watchId !== id) return
      const mine = new RTCPeerConnection({ iceServers })
      peer = mine
      mine.addTransceiver('video', { direction: 'recvonly' })
      mine.addTransceiver('audio', { direction: 'recvonly' })
      // It carries nothing. When one side closes, the other hears it at once.
      mine.createDataChannel('here').addEventListener('close', () => {
        if (mine === peer && mine.connectionState !== 'closed') lose()
      })
      follow(mine)
      await mine.setLocalDescription(await mine.createOffer())
      await gathered(mine)
      await ask(id, mine.localDescription?.sdp ?? '')
      // Their answer can be here before the server is done with the question.
      if (mine.signalingState !== 'have-local-offer') return
      after(ANSWER_MS, () => {
        again('silent')
      })
    } catch (err) {
      console.error('[camera] could not ask for the picture', err)
      again('silent')
    }
  }
  void start()

  return {
    /** What their phone said, from the live copy of the job. */
    hear: (answers: Record<string, WatchAnswer>) => {
      const said = answers[watchId]
      if (!said || isOver || !peer) return
      if (said.refused) {
        give(said.refused)
        return
      }
      if (!said.answer || peer.signalingState !== 'have-local-offer') return
      after(PICTURE_MS, () => {
        again('blocked')
      })
      peer.setRemoteDescription({ type: 'answer', sdp: said.answer }).catch((err: unknown) => {
        console.error('[camera] cannot read what their phone said', err)
        again('blocked')
      })
    },
    stop: () => {
      isOver = true
      clearTimeout(timer)
      peer?.close()
    },
  }
}
export type Looking = ReturnType<typeof startLooking>
