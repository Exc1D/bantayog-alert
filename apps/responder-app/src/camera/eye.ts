import type { Watch } from '../data/job'
import { showTo, type Viewer } from './connection'
import { record } from './recorder'

/** More at once would be too much for the phone and its signal. */
const MOST_VIEWERS = 2
/** The office's page tries again when the picture is lost. The camera waits for it. */
const LINGER_MS = 15_000

export interface LookedAt {
  /** How many pages at the office have the picture now. */
  viewers: number
  /** What the office sees is kept on this phone too. */
  isKept: boolean
  /** The phone does not give us its camera. */
  isBlocked: boolean
}
export const NOBODY: LookedAt = { viewers: 0, isKept: false, isBlocked: false }

export type Reply = { answer: string } | { refused: 'busy' | 'cannot' }

const WISHES: MediaStreamConstraints = {
  video: {
    ...{ facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
    frameRate: { ideal: 15, max: 20 },
  },
  // Their voice is half of it: the wind is taken out, and nothing is played back here.
  audio: { noiseSuppression: true, autoGainControl: true, echoCancellation: false },
}

export const openCamera = () => navigator.mediaDevices.getUserMedia(WISHES)
export const closeCamera = (stream: MediaStream | undefined) => {
  stream?.getTracks().forEach((track) => {
    track.stop()
  })
}

interface EyeOptions {
  uid: string
  /** What and where, for the list of videos. */
  what: string
  reply: (watchId: string, reply: Reply) => Promise<unknown>
  onChange: (seen: LookedAt) => void
}

/**
 * The camera of one job. It only runs while somebody at the office looks: that saves
 * the battery, and the phone's own green dot shows when they do.
 */
export function createEye({ uid, what, reply, onChange }: EyeOptions) {
  const known = new Set<string>()
  const viewers = new Map<string, Viewer>()
  let opening: Promise<MediaStream> | undefined
  let stopRecording: (() => void) | undefined
  let resting: ReturnType<typeof setTimeout> | undefined
  let isOver = false
  let seen = NOBODY

  function show(change: Partial<LookedAt>) {
    seen = { ...seen, ...change }
    if (!isOver) onChange(seen)
  }

  function rest() {
    clearTimeout(resting)
    stopRecording?.()
    stopRecording = undefined
    opening?.then(closeCamera).catch(() => undefined)
    opening = undefined
    show({ isKept: false })
  }

  async function open(): Promise<MediaStream> {
    const stream = await openCamera()
    // A phone call takes the camera away. The next try of the office gets it back.
    stream.getVideoTracks()[0]?.addEventListener('ended', hangUp)
    try {
      stopRecording = record(stream, { uid, what }, () => {
        show({ isKept: false })
      })
      show({ isKept: true })
    } catch (err) {
      console.error('[camera] this phone cannot keep a video', err)
    }
    return stream
  }

  function hangUp() {
    for (const { hangUp: end } of [...viewers.values()]) end()
    rest()
  }

  function gone(id: string) {
    if (!viewers.delete(id)) return
    show({ viewers: viewers.size })
    if (viewers.size > 0) return
    clearTimeout(resting)
    resting = setTimeout(rest, LINGER_MS)
  }

  async function answer(watch: Watch): Promise<Reply> {
    if (viewers.size >= MOST_VIEWERS) return { refused: 'busy' }
    clearTimeout(resting)
    try {
      opening ??= open()
      const viewer = await showTo(watch, await opening, () => {
        gone(watch.id)
      })
      viewers.set(watch.id, viewer)
      show({ viewers: viewers.size, isBlocked: false })
      return { answer: viewer.answer }
    } catch (err) {
      console.error('[camera] cannot show anything', err)
      if (viewers.size === 0) rest()
      show({ isBlocked: true })
      return { refused: 'cannot' }
    }
  }

  return {
    /** Every page that wants to look gets one answer. */
    look: (watches: Watch[]) => {
      for (const watch of watches.filter(({ id }) => !known.has(id))) {
        known.add(watch.id)
        answer(watch)
          .then((said) => (isOver ? undefined : reply(watch.id, said)))
          .catch((err: unknown) => {
            console.error('[camera] the office did not get the answer', err)
          })
      }
    },
    stop: () => {
      isOver = true
      hangUp()
    },
  }
}
export type Eye = ReturnType<typeof createEye>
