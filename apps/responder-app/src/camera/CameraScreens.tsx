import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react'
import {
  BatteryLow,
  Camera,
  CameraOff,
  ChevronsUp,
  CloudOff,
  Eye,
  type LucideIcon,
} from 'lucide-react'
import { Notice, SteadyButton } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { isWaiting } from '../data/outbox'
import { isWorking, type Job, type JobNow } from '../data/job'
import { sosState } from '../job/sos'
import { SosButton } from '../job/SosButton'
import { useSosHold } from '../job/SosHold'
import { t } from '../lib/language'
import { ANSWERS_BODY, isBody } from '../lib/touch'
import { needsScreen, useCamera } from './Camera'
import { closeCamera, NOT_ALLOWED, openCamera } from './eye'
import styles from './Camera.module.css'

/** Long enough to put it on the chest and see that it looks ahead. */
const AIM_MS = 8_000
/** A wet shirt taps a screen all day. It does not hold. */
const HOLD_MS = 500

/** Whether the office has been told, in the words of the person who carries it. */
function useWords(job: JobNow, isShort = false): [LucideIcon, string] {
  const { line } = useJobs()
  const { seen } = useCamera()
  if (seen.isBlocked) return [CameraOff, t('The camera does not work. Turn it off and on again.')]
  if (seen.look === 'live') return [Eye, t('The office sees and hears you')]
  if (seen.look === 'coming') return [Camera, t('The office wants to look. Connecting…')]
  if (seen.look === 'lost') {
    return [CloudOff, t('The office does not get your picture. Use the radio.')]
  }
  if (line === 'lost') return [CloudOff, t('No signal. The office cannot look')]
  const isTold = !job.waiting.some((one) => one.update.kind === 'camera' && isWaiting(one))
  if (!isTold) return [Camera, t('Camera on. The office does not know yet')]
  return [Camera, isShort ? t('Camera on') : t('Camera on. Nobody is looking')]
}

/** On every page while it is on, so that it is never on without them knowing. */
export function CameraBar({ isShort }: { isShort: boolean }) {
  const { job } = useCamera()
  return job ? <Bar job={job} isShort={isShort} /> : null
}

function Bar({ job, isShort }: { job: JobNow; isShort: boolean }) {
  const { seen, lowBattery, turn } = useCamera()
  const isLive = seen.look === 'live'
  const [Icon, words] = useWords(job, isShort)
  return (
    <div className={`${styles.bar ?? ''} ${isLive ? (styles.seen ?? '') : ''}`}>
      <Icon size={24} aria-hidden="true" />
      <span role="status">
        {words}
        {isLive && !seen.isKept && <small>{t('Not saved: this phone is full')}</small>}
        {lowBattery !== undefined && (
          <small>
            <BatteryLow size={18} aria-hidden="true" /> {t('Battery {n}%', { n: lowBattery })}
          </small>
        )}
      </span>
      <SteadyButton
        className={styles.off}
        onClick={() => {
          turn(null)
        }}
      >
        {t('Turn off')}
      </SteadyButton>
    </div>
  )
}

/** The rest of the battery is for calls and for an SOS. */
export function CameraWasLow() {
  const { wasLow } = useCamera()
  if (!wasLow) return null
  return (
    <Notice tone="warn" icon={BatteryLow} role="status">
      {t('The camera is off. What is left of the battery is for calls and SOS.')}
    </Notice>
  )
}

type Aim = 'opening' | 'open' | 'blocked'

/** One look at what the office will see, and then the phone goes on the chest. */
function AimScreen({ job }: { job: JobNow }) {
  const { aim, turn, setIsDark } = useCamera()
  const video = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<Aim>('opening')
  const opened = useEffectEvent((stream: MediaStream) => {
    if (video.current) video.current.srcObject = stream
    setState('open')
    turn(job.id)
  })
  const ready = () => {
    setIsDark(true)
    aim(null)
  }
  const readyByItself = useEffectEvent(ready)
  useEffect(() => {
    let isGone = false
    const opening = openCamera()
    opening
      .then((stream) => {
        if (!isGone) opened(stream)
      })
      .catch((err: unknown) => {
        console.warn('[camera] this phone does not give it', err)
        if (!isGone) setState('blocked')
      })
    return () => {
      isGone = true
      opening.then(closeCamera).catch(() => undefined)
    }
  }, [])
  const isOpen = state === 'open'
  useEffect(() => {
    if (!isOpen) return
    const timer = setTimeout(readyByItself, AIM_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isOpen])
  return (
    <div className={styles.aim}>
      {/* What it sees now, and there is nothing to hear yet. */}
      <video ref={video} className={styles.view} autoPlay muted playsInline aria-hidden="true" />
      <div className={styles.under}>
        {state === 'blocked' ? (
          <Notice tone="warn" icon={CameraOff} role="alert">
            {t(NOT_ALLOWED)}
          </Notice>
        ) : (
          <h1 role="status">
            {isOpen ? t('Put the phone on your chest') : t('Opening the camera…')}
          </h1>
        )}
        {isOpen && <p>{t('The screen goes dark by itself. You do not have to touch it.')}</p>}
        {isOpen && (
          <SteadyButton look="go" icon={Camera} onClick={ready}>
            {t('It is in place')}
          </SteadyButton>
        )}
        <div className={styles.two}>
          <SteadyButton
            onClick={() => {
              if (isOpen) turn(null)
              aim(null)
            }}
          >
            {isOpen ? t('Turn off') : t('Go back')}
          </SteadyButton>
          <SosButton job={job} />
        </div>
      </div>
    </div>
  )
}

/** How far a finger goes up to open it. */
const SLIDE_PX = 90

/** Whether the office sees them, large enough for one look down. */
function OnChest({ job }: { job: JobNow }) {
  const [Icon, words] = useWords(job)
  return (
    <>
      <Icon size={44} aria-hidden="true" />
      <strong role="status">{words}</strong>
    </>
  )
}

/** They can be in danger on any of these, also when it was just called off. */
function useSosJob(camera: JobNow | undefined): Job | undefined {
  const { open, ended, sos } = useJobs()
  // One that is out already is on the screen behind this. After an answer they may need another.
  if (sos.some((one) => sosState(one) !== 'answered')) return undefined
  return camera ?? open.find(({ now }) => isWorking(now)) ?? ended[0]
}

function HowToOpen({ isHeld }: { isHeld: boolean }) {
  const { isHeld: isSosHeld } = useSosHold()
  const words = isHeld ? t('Now slide up') : t('To open: hold with one fingertip, then slide up')
  return (
    <span className={styles.slide}>
      <ChevronsUp size={32} aria-hidden="true" />
      {/* The thumb covers the button. */}
      {isSosHeld ? `SOS: ${t('Keep holding')}` : words}
    </span>
  )
}

/** One finger that stays for a moment and then goes up. Nothing else opens it. */
function useSlideUp(onOpen: () => void) {
  const held = useRef<{ y: number; at: number }>(undefined)
  const [isHeld, setIsHeld] = useState(false)
  const letGo = () => {
    held.current = undefined
    setIsHeld(false)
  }
  const touches = {
    onPointerDown: (event: PointerEvent) => {
      if (!event.isPrimary || isBody(event)) return
      held.current = { y: event.clientY, at: performance.now() }
      setIsHeld(true)
    },
    onPointerMove: (event: PointerEvent) => {
      const from = held.current
      if (!from || !event.isPrimary) return
      const isLong = performance.now() - from.at >= HOLD_MS
      if (isBody(event)) letGo()
      else if (isLong && from.y - event.clientY >= SLIDE_PX) onOpen()
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
  }
  return { isHeld, letGo, touches }
}

/**
 * On their chest. Nearly black, so that it shows nobody where they are and saves the
 * battery. When something urgent comes it is a window: they see and hear it, and the
 * wet shirt against the screen still cannot answer for them.
 */
function ChestScreen({ job, isWindow }: { job: JobNow | undefined; isWindow: boolean }) {
  const { setIsDark } = useCamera()
  const sosJob = useSosJob(job)
  const dialog = useRef<HTMLDialogElement>(null)
  const { isHeld, letGo, touches } = useSlideUp(() => {
    setIsDark(false)
  })
  // Over everything, also over a question that they left open. What they typed stays there.
  const lock = () => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }
  useEffect(lock, [])
  return (
    <dialog
      ref={dialog}
      {...{ [ANSWERS_BODY]: '' }}
      className={`${styles.chest ?? ''} ${isWindow ? (styles.window ?? '') : ''}`}
      aria-label={t('The screen is locked')}
      // The back gesture is a slide from the side: a shirt can do that.
      onCancel={(event) => {
        event.preventDefault()
      }}
      onClose={lock}
      // Two at once is a body, not a finger.
      onPointerDownCapture={(event) => {
        if (!event.isPrimary) letGo()
      }}
    >
      <button
        type="button"
        className={styles.wake}
        {...touches}
        onContextMenu={(event) => {
          event.preventDefault()
        }}
        onClick={({ detail }) => {
          // A keyboard or a screen reader cannot hold.
          if (detail === 0) setIsDark(false)
        }}
      >
        {job && !isWindow && <OnChest job={job} />}
        <HowToOpen isHeld={isHeld} />
      </button>
      {sosJob && (
        <div className={styles.sos}>
          <SosButton job={sosJob} isOnChest />
        </div>
      )}
    </dialog>
  )
}

/**
 * `whole` is in place of the page. `lock` lies over it for as long as the phone is on
 * their chest: black, or a window to whatever is urgent.
 */
export function useCameraScreen(isCovered: boolean): { whole?: ReactNode; lock?: ReactNode } {
  const jobs = useJobs()
  const { job, aiming, aim, isDark, setIsDark } = useCamera()
  const isNeeded = isCovered || needsScreen(jobs)
  const mustStop = isNeeded && aiming !== null
  const isOn = job !== undefined
  useEffect(() => {
    if (!mustStop) return
    aim(null)
    // It is on, so it may hang on their chest by now.
    if (isOn) setIsDark(true)
  }, [mustStop, isOn, aim, setIsDark])
  const aimed = jobs.open.find(({ id, now }) => id === aiming && isWorking(now))
  if (aimed && !isNeeded) return { whole: <AimScreen key={aimed.id} job={aimed} /> }
  return isDark ? { lock: <ChestScreen job={job} isWindow={isNeeded || !isOn} /> } : {}
}
