import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import { Eye, Maximize, Minimize, Volume2, VolumeX, X } from 'lucide-react'
import { watchCamera } from '../../data/actions'
import type { Team } from '../../lib/incidents'
import { startLooking, type Looking, type LookState } from '../../lib/looking'
import { clockTime } from '../../lib/words'
import { Spot } from '../../ui/Spot'
import { Button } from '../../ui/ui'

const RADIO = 'Use the radio.'
const WORDS: Record<Exclude<LookState, 'live'>, (name: string) => string> = {
  finding: (name) => `Getting the picture from ${name}…`,
  lost: () => 'The picture stopped. Getting it back…',
  silent: (name) =>
    `The phone of ${name} does not answer. It may have no signal. ${RADIO} This page keeps trying.`,
  blocked: (name) =>
    `The phone of ${name} answered, but no picture gets through. ${RADIO} This page keeps trying.`,
  stopped: (name) => `Stopped trying to reach the phone of ${name}. ${RADIO}`,
  busy: () => 'Two others are looking through this camera already.',
  cannot: (name) => `The camera of ${name} does not work right now. ${RADIO}`,
}
const IS_TRYING: readonly LookState[] = ['finding', 'lost']

/**
 * The phone on their chest. The responder turned it on, and hears it when somebody looks.
 * Nothing is asked from them: whoever needs to know looks, and speaks to them by radio.
 */
export function TeamCamera({ team, name }: { team: Team; name: string }) {
  const [isWatching, setIsWatching] = useState(false)
  const { on = false, at = 0 } = team.camera ?? {}
  if (!on && !isWatching) return null
  const stop = () => {
    setIsWatching(false)
  }
  return (
    <Spot id={`camera-${team.dispatchId}`}>
      <div className="mt-2 rounded-lg border border-line p-2">
        {on && isWatching ? (
          <Picture team={team} name={name} onStop={stop} />
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="mr-auto font-semibold" role="status">
              {on ? `Camera on since ${clockTime(at)}` : `The camera of ${name} is off now.`}
            </p>
            {on ? (
              <Button
                look="act"
                className="px-3"
                onClick={() => {
                  setIsWatching(true)
                }}
              >
                <Eye size={18} aria-hidden="true" /> Watch
              </Button>
            ) : (
              <Button className="px-3" onClick={stop}>
                OK
              </Button>
            )}
          </div>
        )}
      </div>
    </Spot>
  )
}

function useLooking({ dispatchId, watch }: Team) {
  const [state, setState] = useState<LookState>('finding')
  const [stream, setStream] = useState<MediaStream>()
  const [attempt, setAttempt] = useState(0)
  const looking = useRef<Looking>(undefined)
  useEffect(() => {
    const now = startLooking({
      ask: (watchId, offer) => watchCamera(dispatchId, watchId, offer),
      ...{ onState: setState, onPicture: setStream },
    })
    looking.current = now
    return now.stop
  }, [dispatchId, attempt])
  useEffect(() => {
    if (watch) looking.current?.hear(watch)
  }, [watch])
  const tryAgain = () => {
    setState('finding')
    setAttempt((before) => before + 1)
  }
  return { state, stream, tryAgain }
}

const FROZEN_MS = 3_000

/** The line can be there without a new picture. Whoever decides from it has to know. */
function useStandsStill(video: RefObject<HTMLVideoElement | null>, isLive: boolean) {
  const [since, setSince] = useState<number>()
  useEffect(() => {
    if (!isLive) return
    let frames = -1
    let at = Date.now()
    const timer = setInterval(() => {
      const now = video.current?.getVideoPlaybackQuality().totalVideoFrames ?? 0
      // Behind another window the browser draws nothing.
      if (now !== frames || document.hidden) {
        frames = now
        at = Date.now()
      }
      setSince(Date.now() - at >= FROZEN_MS ? at : undefined)
    }, 1_000)
    return () => {
      clearInterval(timer)
      setSince(undefined)
    }
  }, [video, isLive])
  return since
}

/** A window on top of the picture is closed first. */
const hasWindow = () => document.querySelector('[aria-modal=true]') !== null

/**
 * The app itself goes full screen, not the bare picture: an SOS, a lost line and
 * every other bar stay in sight above it, and so does what is wrong with the picture.
 */
function useBig() {
  const [isBig, setIsBig] = useState(false)
  const { key } = useLocation()
  const leave = useCallback(() => {
    setIsBig(false)
    if (document.fullscreenElement) void document.exitFullscreen()
  }, [])
  const enter = () => {
    setIsBig(true)
    // Phones may have no full screen for a page. Then it fills the window.
    if (!document.fullscreenEnabled) return
    document.documentElement.requestFullscreen().catch((err: unknown) => {
      console.warn('[camera] no full screen, so it fills the window', err)
    })
  }
  useEffect(() => {
    if (!isBig) return
    const onChange = () => {
      if (!document.fullscreenElement && !hasWindow()) setIsBig(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !hasWindow()) leave()
    }
    document.addEventListener('fullscreenchange', onChange)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      document.removeEventListener('keydown', onKey)
      // Also when somebody opens an incident from the bar above the picture.
      leave()
    }
  }, [isBig, leave, key])
  return { isBig, toggle: isBig ? leave : enter }
}

function Label({ stillSince, name }: { stillSince: number | undefined; name: string }) {
  return stillSince === undefined ? (
    <p className="absolute top-2 left-2 rounded bg-stop px-2 py-0.5 text-[13px] font-bold text-white">
      Live · {name}
    </p>
  ) : (
    <p
      role="status"
      className="absolute inset-x-2 top-2 rounded bg-black/80 px-2 py-1 font-semibold text-warn"
    >
      The picture stands still since {clockTime(stillSince)}. {RADIO}
    </p>
  )
}

interface OnPictureProps {
  state: LookState
  stillSince: number | undefined
  name: string
}

/** What to know about the picture, always on the picture itself. */
function OnPicture({ state, stillSince, name }: OnPictureProps) {
  if (state === 'live') return <Label stillSince={stillSince} name={name} />
  return (
    <p
      role="status"
      className="absolute inset-0 grid place-items-center p-4 text-center font-semibold text-balance"
    >
      {WORDS[state](name)}
    </p>
  )
}

interface ButtonsProps {
  isMuted: boolean
  isBig: boolean
  onSound: () => void
  onSize: () => void
  onStop: () => void
  onTryAgain: (() => void) | undefined
}

function PictureButtons({ isMuted, isBig, onSound, onSize, onStop, onTryAgain }: ButtonsProps) {
  const Sound = isMuted ? VolumeX : Volume2
  const Size = isBig ? Minimize : Maximize
  return (
    <div className="flex flex-wrap gap-2">
      {onTryAgain && (
        <Button look="act" className="px-3" onClick={onTryAgain}>
          Try again
        </Button>
      )}
      <Button className="px-3" onClick={onSound}>
        <Sound size={18} aria-hidden="true" /> {isMuted ? 'Turn sound on' : 'Turn sound off'}
      </Button>
      <Button className="px-3" onClick={onSize}>
        <Size size={18} aria-hidden="true" /> {isBig ? 'Leave full screen' : 'Full screen'}
      </Button>
      <Button className="ml-auto px-3" onClick={onStop}>
        <X size={18} aria-hidden="true" /> Stop watching
      </Button>
    </div>
  )
}

function Picture({ team, name, onStop }: { team: Team; name: string; onStop: () => void }) {
  const { state, stream, tryAgain } = useLooking(team)
  const video = useRef<HTMLVideoElement>(null)
  const [isMuted, setIsMuted] = useState(false)
  const { isBig, toggle } = useBig()
  const stillSince = useStandsStill(video, state === 'live')
  useEffect(() => {
    const screen = video.current
    if (!screen || !stream) return
    screen.srcObject = stream
    screen.play().catch(() => {
      // Some browsers play no sound before a click on the page itself.
      setIsMuted(true)
    })
  }, [stream])
  return (
    <div
      data-big={isBig || undefined}
      className={
        isBig ? 'visible fixed inset-0 z-[1100] flex flex-col gap-2 bg-base p-2' : 'space-y-2'
      }
    >
      <div className={isBig ? 'relative min-h-0 flex-1' : 'relative'}>
        {/* eslint-disable-next-line jsx-a11y/media-has-caption -- live from the scene */}
        <video
          ref={video}
          autoPlay
          playsInline
          muted={isMuted}
          aria-label={`What ${name} sees now`}
          className={`w-full rounded-md bg-black object-contain ${isBig ? 'h-full' : 'max-h-[60vh] min-h-48'} ${state === 'live' ? '' : 'opacity-40'}`}
        />
        <OnPicture {...{ state, stillSince, name }} />
      </div>
      <PictureButtons
        {...{ isMuted, isBig, onSize: toggle, onStop }}
        onSound={() => {
          setIsMuted(!isMuted)
        }}
        onTryAgain={state === 'live' || IS_TRYING.includes(state) ? undefined : tryAgain}
      />
      {!isBig && (
        <p className="text-[13px] text-soft">
          {name} hears a sound when somebody starts to watch. The video is saved on their phone
          only.
        </p>
      )}
    </div>
  )
}
