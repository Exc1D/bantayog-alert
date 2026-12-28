import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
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
import { isWorking, type JobNow } from '../data/job'
import { isFinger, SosButton } from '../job/SosButton'
import { t } from '../lib/language'
import { needsScreen, useCamera } from './Camera'
import { closeCamera, NOT_ALLOWED, openCamera } from './eye'
import styles from './Camera.module.css'

/** Long enough to put it on the chest and see that it looks ahead. */
const AIM_MS = 8_000
/** A wet shirt taps a screen all day. It does not hold. */
const HOLD_MS = 500

/** Whether the office has been told, in the words of the person who carries it. */
function stateOf(job: JobNow, seen: ReturnType<typeof useCamera>['seen']): [LucideIcon, string] {
  if (seen.isBlocked) return [CameraOff, t('The camera does not work. Turn it off and on again.')]
  if (seen.look === 'live') return [Eye, t('The office sees and hears you')]
  if (seen.look === 'coming') return [Camera, t('The office wants to look. Connecting…')]
  if (seen.look === 'lost') {
    return [CloudOff, t('The office does not get your picture. Use the radio.')]
  }
  const isTold = !job.waiting.some((one) => one.update.kind === 'camera' && isWaiting(one))
  return [
    Camera,
    isTold ? t('Camera on. Nobody is looking') : t('Camera on. The office does not know yet'),
  ]
}

/** On every page while it is on, so that it is never on without them knowing. */
export function CameraBar() {
  const { job } = useCamera()
  return job ? <Bar job={job} /> : null
}

function Bar({ job }: { job: JobNow }) {
  const { seen, lowBattery, turn } = useCamera()
  const isLive = seen.look === 'live'
  const [Icon, words] = stateOf(job, seen)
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

/**
 * On their chest. Nearly black, so that it shows nobody where they are and saves the
 * battery. Only two things can be done here, and both need one finger that stays: the
 * screen lies against a wet shirt.
 */
function ChestScreen({ job }: { job: JobNow }) {
  const { seen, setIsDark } = useCamera()
  const held = useRef<{ y: number; at: number }>(undefined)
  const [isHeld, setIsHeld] = useState(false)
  const [Icon, words] = stateOf(job, seen)
  const letGo = () => {
    held.current = undefined
    setIsHeld(false)
  }
  return (
    <div
      className={styles.chest}
      // Two at once is a body, not a finger.
      onPointerDownCapture={(event) => {
        if (!event.isPrimary) letGo()
      }}
    >
      <button
        type="button"
        className={styles.wake}
        onPointerDown={(event) => {
          if (!isFinger(event)) return
          held.current = { y: event.clientY, at: performance.now() }
          setIsHeld(true)
        }}
        onPointerMove={({ clientY, isPrimary }) => {
          const from = held.current
          if (!from || !isPrimary) return
          const isLong = performance.now() - from.at >= HOLD_MS
          if (isLong && from.y - clientY >= SLIDE_PX) setIsDark(false)
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onContextMenu={(event) => {
          event.preventDefault()
        }}
        onClick={({ detail }) => {
          // A keyboard or a screen reader cannot hold.
          if (detail === 0) setIsDark(false)
        }}
      >
        <Icon size={44} aria-hidden="true" />
        <strong role="status">{words}</strong>
        <ChevronsUp size={32} aria-hidden="true" />
        <span>{isHeld ? t('Now slide up') : t('To open: hold, then slide up')}</span>
      </button>
      <SosButton job={job} isOnChest />
    </div>
  )
}

/**
 * In place of the page, as long as nothing more urgent is there. After something urgent
 * the screen stays on: they have just said yes, and now they read where to go.
 */
export function useCameraScreen(isCovered: boolean): ReactNode {
  const jobs = useJobs()
  const { job, aiming, aim, isDark, setIsDark } = useCamera()
  const isNeeded = isCovered || needsScreen(jobs)
  const mustOpen = isNeeded && (isDark || aiming !== null)
  useEffect(() => {
    if (!mustOpen) return
    aim(null)
    setIsDark(false)
  }, [mustOpen, aim, setIsDark])
  if (isNeeded) return null
  const aimed = jobs.open.find(({ id, now }) => id === aiming && isWorking(now))
  if (aimed) return <AimScreen key={aimed.id} job={aimed} />
  return job && isDark ? <ChestScreen job={job} /> : null
}
