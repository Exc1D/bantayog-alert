import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { KeepAwake } from '@capacitor-community/keep-awake'
import { httpsCallable } from 'firebase/functions'
import { functions } from '../app/firebase'
import { useJobs } from '../data/Jobs'
import { isWorking, type JobNow } from '../data/job'
import { keepBeeping, lookedAt, tick } from '../lib/alarm'
import { t } from '../lib/language'
import { ignoreBody } from '../lib/touch'
import { placeName, typeName } from '../lib/words'
import { getBatteryPercentage } from '../services/telemetry-client'
import { createEye, NOBODY, type Eye, type Reply, type LookedAt } from './eye'
import styles from './Camera.module.css'
import { dropOldVideos } from './videos'

/** Calls and an SOS need the rest of it. */
const LOWEST_BATTERY = 20
const LOW_BATTERY = 30
const BATTERY_EVERY_MS = 60_000
/** Nobody has touched the screen for this long: it is on their chest. */
const IDLE_MS = 60_000
/** The picture was gone for a moment. That is not somebody new. */
const SAME_LOOK_MS = 60_000

interface CameraNow {
  /** The job it is on for. */
  job: JobNow | undefined
  seen: LookedAt
  /** In percent, once it gets low. */
  lowBattery: number | undefined
  /** It was turned off to keep the rest of the battery. */
  wasLow: boolean
  /** The job they are pointing it for right now. */
  aiming: string | null
  aim: (jobId: string | null) => void
  /** On their chest: nothing on the screen can be pressed until they open it. */
  isDark: boolean
  setIsDark: (isDark: boolean) => void
  /** On for this job and no other. `null`: off. */
  turn: (jobId: string | null) => void
}
const nothing = () => undefined
const OFF: CameraNow = {
  ...{ job: undefined, seen: NOBODY, lowBattery: undefined, wasLow: false, aiming: null },
  ...{ aim: nothing, isDark: false, setIsDark: nothing, turn: nothing },
}
const CameraContext = createContext<CameraNow>(OFF)
export const useCamera = () => useContext(CameraContext)

/** Another call, or an SOS: they have to see what is on the screen. */
export const needsScreen = ({ open, sos }: { open: JobNow[]; sos: JobNow[] }) =>
  sos.length > 0 || open.some(({ now }) => now === 'asked')

export const canShow = () => 'mediaDevices' in navigator && 'RTCPeerConnection' in window

const PATIENCE_MS = 10_000
const showCamera = async (dispatchId: string, watchId: string, reply: Reply) => {
  const { data } = await httpsCallable<object, { status: 'told' | 'gone' }>(
    ...([functions, 'showCamera', { timeout: PATIENCE_MS }] as const),
  )({ dispatchId, watchId, ...reply })
  return data.status
}

function useEye(uid: string, job: JobNow | undefined): LookedAt {
  const [seen, setSeen] = useState(NOBODY)
  const eye = useRef<Eye>(undefined)
  const jobId = job?.id
  const make = useEffectEvent((id: string) =>
    createEye({
      ...{ uid, what: job ? `${typeName(job.type)}, ${placeName(job)}` : '', onChange: setSeen },
      reply: (watchId, reply) => showCamera(id, watchId, reply),
    }),
  )
  useEffect(() => {
    if (!jobId) return
    const made = make(jobId)
    eye.current = made
    return () => {
      made.stop()
      eye.current = undefined
      setSeen(NOBODY)
    }
  }, [jobId, uid])
  const watches = job?.watches
  useEffect(() => {
    if (jobId && watches) eye.current?.look(watches)
  }, [jobId, watches])
  return seen
}

/** They hear and feel it when somebody at the office has their picture. */
function useLookedAt({ look }: LookedAt) {
  const isSeen = look === 'live'
  const endedAt = useRef(-Infinity)
  useEffect(() => {
    if (!isSeen) return
    if (performance.now() - endedAt.current > SAME_LOOK_MS) lookedAt()
    return () => {
      endedAt.current = performance.now()
    }
  }, [isSeen])
}

function useBattery(isOn: boolean, onEmpty: () => void): number | undefined {
  const [battery, setBattery] = useState<number>()
  const empty = useEffectEvent(onEmpty)
  useEffect(() => {
    if (!isOn) return
    const check = () => {
      getBatteryPercentage()
        .then((percent) => {
          setBattery(percent)
          if (percent <= LOWEST_BATTERY) empty()
        })
        .catch((err: unknown) => {
          console.error('[camera] cannot read the battery', err)
        })
    }
    check()
    const timer = setInterval(check, BATTERY_EVERY_MS)
    return () => {
      clearInterval(timer)
    }
  }, [isOn])
  return isOn && battery !== undefined && battery <= LOW_BATTERY ? battery : undefined
}

/** A phone that goes to sleep closes its camera. */
function useAwake(isOn: boolean) {
  useEffect(() => {
    if (!isOn) return
    const stay = () => {
      if (document.visibilityState !== 'visible') return
      KeepAwake.keepAwake().catch((err: unknown) => {
        console.warn('[camera] this phone may go to sleep', err)
      })
    }
    stay()
    document.addEventListener('visibilitychange', stay)
    return () => {
      document.removeEventListener('visibilitychange', stay)
      KeepAwake.allowSleep().catch(() => undefined)
    }
  }, [isOn])
}

const LOCKED = 'bantayog.responder.locked'

function useDark(isOn: boolean) {
  // The page can start again while the phone hangs on their chest.
  const [isDark, setIsDark] = useState(() => sessionStorage.getItem(LOCKED) !== null)
  useEffect(() => {
    if (isDark) sessionStorage.setItem(LOCKED, 'yes')
    else sessionStorage.removeItem(LOCKED)
  }, [isDark])
  const isLit = isOn && !isDark
  useEffect(() => {
    if (!isLit) return
    let timer: ReturnType<typeof setTimeout>
    const wait = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        setIsDark(true)
      }, IDLE_MS)
    }
    wait()
    document.addEventListener('pointerdown', wait)
    document.addEventListener('keydown', wait)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerdown', wait)
      document.removeEventListener('keydown', wait)
    }
  }, [isLit])
  // Not only while the camera is on. When the job is called off or the battery is low, it
  // goes off by itself, and the phone still lies against them.
  return { isDark, setIsDark }
}

const SAID_MS = 3_000

/** Says why nothing happened: it can also be a flat thumb in a thick glove. */
function IgnoresBody() {
  const [saidAt, setSaidAt] = useState<number>()
  useEffect(
    () =>
      ignoreBody(() => {
        setSaidAt(performance.now())
        tick()
      }),
    [],
  )
  useEffect(() => {
    if (saidAt === undefined) return
    const timer = setTimeout(setSaidAt, SAID_MS, undefined)
    return () => {
      clearTimeout(timer)
    }
  }, [saidAt])
  return (
    saidAt !== undefined && (
      <p className={styles.fingertip} role="status">
        {t('Use one fingertip')}
      </p>
    )
  )
}

/**
 * The phone on their chest is the eyes and ears of the office. They turn it on once, and
 * then never have to look at it: whoever is at the office looks when they need to.
 */
export function CameraProvider({ children }: { children: ReactNode }) {
  const { uid, open, tell } = useJobs()
  const job = open.find(({ now, isCameraOn }) => isCameraOn && isWorking(now))
  const isOn = job !== undefined
  const [aiming, aim] = useState<string | null>(null)
  const [wasLow, setWasLow] = useState(false)
  /** One phone, one camera: whoever turns it off for one job does not want it on for another. */
  const turn = useCallback(
    (jobId: string | null) => {
      setWasLow(false)
      for (const { id } of open.filter(({ id, isCameraOn }) => isCameraOn && id !== jobId)) {
        tell(id, [{ kind: 'camera', on: false }])
      }
      if (jobId) tell(jobId, [{ kind: 'camera', on: true }])
    },
    [open, tell],
  )
  const { isDark, setIsDark } = useDark(isOn)
  const seen = useEye(uid, job)
  useLookedAt(seen)
  useAwake(isOn)
  const lowBattery = useBattery(isOn, () => {
    turn(null)
    setWasLow(true)
    // They do not look at the phone now.
    keepBeeping(1)
  })
  useEffect(() => {
    dropOldVideos().catch((err: unknown) => {
      console.warn('[videos] cannot look for old ones', err)
    })
  }, [])

  const camera = useMemo<CameraNow>(
    () => ({ job, seen, lowBattery, wasLow, aiming, aim, isDark, setIsDark, turn }),
    [job, seen, lowBattery, wasLow, aiming, isDark, setIsDark, turn],
  )
  return (
    <CameraContext value={camera}>
      {children}
      {isOn && <IgnoresBody />}
    </CameraContext>
  )
}
