import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { BatteryLow, Camera, CameraOff, Eye, type LucideIcon } from 'lucide-react'
import { Notice, SteadyButton } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { isWaiting } from '../data/outbox'
import { isWorking, type JobNow } from '../data/job'
import { SosButton } from '../job/SosButton'
import { t } from '../lib/language'
import { useCamera } from './Camera'
import { closeCamera, openCamera } from './eye'
import styles from './Camera.module.css'

/** Long enough to put it on the chest and see that it looks ahead. */
const AIM_MS = 8_000
/** A wet shirt taps a screen all day. It does not hold. */
const HOLD_MS = 800

/** Whether the office has been told, in the words of the person who carries it. */
function stateOf(job: JobNow, seen: ReturnType<typeof useCamera>['seen']): [LucideIcon, string] {
  if (seen.isBlocked) return [CameraOff, t('The camera does not work. Turn it off and on again.')]
  if (seen.viewers > 0) return [Eye, t('The office sees and hears you')]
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
  const [Icon, words] = stateOf(job, seen)
  return (
    <div className={`${styles.bar ?? ''} ${seen.viewers > 0 ? (styles.seen ?? '') : ''}`}>
      <Icon size={24} aria-hidden="true" />
      <span role="status">
        {words}
        {seen.viewers > 0 && !seen.isKept && <small>{t('Not saved: this phone is full')}</small>}
        {lowBattery !== undefined && (
          <small>
            <BatteryLow size={18} aria-hidden="true" />{' '}
            {t('Battery {n}%. At 20% the camera turns off.', { n: lowBattery })}
          </small>
        )}
      </span>
      <SteadyButton
        className={styles.off}
        onClick={() => {
          turn(job.id, false)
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
function AimScreen({ jobId }: { jobId: string }) {
  const { aim, turn, setIsDark } = useCamera()
  const video = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<Aim>('opening')
  const opened = useEffectEvent((stream: MediaStream) => {
    if (video.current) video.current.srcObject = stream
    setState('open')
    turn(jobId, true)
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
            {t(
              'This phone does not let the app use the camera and the microphone. Allow both in the settings of the phone, and try again.',
            )}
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
        <SteadyButton
          onClick={() => {
            if (isOpen) turn(jobId, false)
            aim(null)
          }}
        >
          {isOpen ? t('Turn off') : t('Go back')}
        </SteadyButton>
      </div>
    </div>
  )
}

/**
 * On their chest. Nearly black, so that it shows nobody where they are and saves the
 * battery. Only two things can be done here, and both need a finger that stays.
 */
function ChestScreen({ job }: { job: JobNow }) {
  const { seen, setIsDark } = useCamera()
  const [isHeld, setIsHeld] = useState(false)
  const [Icon, words] = stateOf(job, seen)
  const open = useEffectEvent(() => {
    setIsDark(false)
  })
  useEffect(() => {
    if (!isHeld) return
    const timer = setTimeout(open, HOLD_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isHeld])
  const letGo = () => {
    setIsHeld(false)
  }
  return (
    <div className={styles.chest}>
      <button
        type="button"
        className={styles.wake}
        onPointerDown={() => {
          setIsHeld(true)
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onPointerLeave={letGo}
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
        <span>{isHeld ? t('Keep holding') : t('Hold here to open the screen')}</span>
      </button>
      <SosButton job={job} />
    </div>
  )
}

/** In place of the page, once nothing more urgent is there. */
export function useCameraScreen(): ReactNode {
  const { open, sos } = useJobs()
  const { job, aiming, isDark } = useCamera()
  if (aiming && open.some(({ id, now }) => id === aiming && isWorking(now))) {
    return <AimScreen key={aiming} jobId={aiming} />
  }
  // Another call, or an SOS: they have to see what is on the screen.
  const isNeeded = sos.length > 0 || open.some(({ now }) => now === 'asked')
  return job && isDark && !isNeeded ? <ChestScreen job={job} /> : null
}
