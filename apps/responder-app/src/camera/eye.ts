import type { Watch } from '../data/job'
import type { Words } from '../lib/filipino'
import { showTo, type Viewer } from './connection'
import { record } from './recorder'

/** More at once would be too much for the phone and its signal. */
const MOST_VIEWERS = 2
/** The office's page tries again when the picture is lost. The camera waits for it. */
const LINGER_MS = 15_000

/** `coming`: they want to look, and the picture is not there yet. */
export type Look = 'none' | 'coming' | 'live' | 'lost'

export interface LookedAt {
  look: Look
  /** What the office sees is kept on this phone too. */
  isKept: boolean
  /** The phone does not give us its camera. */
  isBlocked: boolean
}
export const NOBODY: LookedAt = { look: 'none', isKept: false, isBlocked: false }

export type Reply = { answer: string } | { refused: 'busy' | 'cannot' }

const WISHES: MediaStreamConstraints = {
  video: {
    ...{ facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
    frameRate: { ideal: 15, max: 20 },
  },
  // Their voice is half of it: the wind is taken out, and nothing is played back here.
  audio: { noiseSuppression: true, autoGainControl: true, echoCancellation: false },
}

export const NOT_ALLOWED: Words =
  'This phone does not let the app use the camera and the microphone. Allow both in the settings of the phone, and try again.'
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
  /** `gone`: that was asked a while ago, and nobody waits for it any more. */
  reply: (watchId: string, reply: Reply) => Promise<'told' | 'gone'>
  onChange: (seen: LookedAt) => void
}

/**
 * The camera of one job. It only runs while somebody at the office looks: that saves
 * the battery, and the phone's own green dot shows when they do.
 */
export function createEye({ uid, what, reply, onChange }: EyeOptions) {
  const known = new Set<string>()
  const viewers = new Map<string, Viewer>()
  /** Who waits for the picture, and who really has it. */
  const coming = new Set<string>()
  const live = new Set<string>()
  let isLost = false
  let opening: Promise<MediaStream> | undefined
  let stopRecording: (() => void) | undefined
  let resting: ReturnType<typeof setTimeout> | undefined
  let isOver = false
  let seen = NOBODY

  function show(change: Partial<LookedAt>) {
    seen = { ...seen, ...change }
    if (!isOver) onChange(seen)
  }

  /** "They see you" only while a picture gets there. They would wait for help that nobody sends. */
  function look(): Look {
    if (live.size > 0) return navigator.onLine ? 'live' : 'lost'
    if (isLost) return 'lost'
    return coming.size > 0 ? 'coming' : 'none'
  }
  const showLook = () => {
    show({ look: look() })
  }
  window.addEventListener('offline', showLook)
  window.addEventListener('online', showLook)

  function rest() {
    clearTimeout(resting)
    stopRecording?.()
    stopRecording = undefined
    opening?.then(closeCamera).catch(() => undefined)
    opening = undefined
    isLost = false
    show({ look: look(), isKept: false })
  }

  async function open(): Promise<MediaStream> {
    const stream = await openCamera()
    // A phone call takes the camera away. The next try of the office gets it back.
    stream.getVideoTracks()[0]?.addEventListener('ended', hangUp)
    return stream
  }

  function keep(stream: MediaStream) {
    if (stopRecording) return
    try {
      stopRecording = record(stream, { uid, what }, () => {
        show({ isKept: false })
      })
      show({ isKept: true })
    } catch (err) {
      console.error('[camera] this phone cannot keep a video', err)
    }
  }

  function hangUp() {
    for (const { hangUp: end } of [...viewers.values()]) end()
    rest()
  }

  function turnLive(id: string, isLive: boolean, stream: MediaStream) {
    if (isLive) {
      live.add(id)
      keep(stream)
    } else live.delete(id)
    isLost = live.size === 0
    showLook()
  }

  function gone(id: string, wasLost: boolean) {
    const wasWaiting = coming.delete(id)
    live.delete(id)
    if (!viewers.delete(id)) return
    if (live.size === 0) isLost = wasLost && wasWaiting
    showLook()
    if (viewers.size > 0) return
    clearTimeout(resting)
    resting = setTimeout(rest, LINGER_MS)
  }

  async function answer(watch: Watch): Promise<Reply> {
    if (viewers.size >= MOST_VIEWERS) return { refused: 'busy' }
    clearTimeout(resting)
    try {
      opening ??= open()
      const stream = await opening
      const viewer = await showTo(watch, stream, {
        onLive: (isLive) => {
          turnLive(watch.id, isLive, stream)
        },
        onGone: (wasLost) => {
          gone(watch.id, wasLost)
        },
      })
      viewers.set(watch.id, viewer)
      show({ isBlocked: false })
      return { answer: viewer.answer }
    } catch (err) {
      console.error('[camera] cannot show anything', err)
      if (viewers.size === 0) rest()
      show({ isBlocked: true })
      return { refused: 'cannot' }
    }
  }

  async function meet(watch: Watch) {
    const said = await answer(watch)
    if (isOver) return
    const heard = await reply(watch.id, said)
    const viewer = viewers.get(watch.id)
    if (heard === 'gone') viewer?.hangUp()
    else if (viewer) {
      coming.add(watch.id)
      showLook()
    }
  }

  return {
    /** Every page that wants to look gets one answer. */
    look: (watches: Watch[]) => {
      for (const watch of watches.filter(({ id }) => !known.has(id))) {
        known.add(watch.id)
        meet(watch).catch((err: unknown) => {
          console.error('[camera] the office did not get the answer', err)
        })
      }
    },
    stop: () => {
      isOver = true
      window.removeEventListener('offline', showLook)
      window.removeEventListener('online', showLook)
      hangUp()
    },
  }
}
export type Eye = ReturnType<typeof createEye>
