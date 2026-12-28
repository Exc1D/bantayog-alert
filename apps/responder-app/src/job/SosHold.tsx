import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { Siren } from 'lucide-react'
import { isSecondTap, passed, Sheet, SteadyButton } from '../components/ui'
import { useJobs } from '../data/Jobs'
import type { Job } from '../data/job'
import { t } from '../lib/language'
import styles from './Job.module.css'

const HOLD_MS = 1_500
/** Longer than any tap. Whoever holds on for this long means it. */
const TAP_MS = 400

type Try =
  /**
   * isSecondTap: let go at once, it was meant for the question that was here.
   * isOnChest: a shirt cannot answer a question, so there is none.
   */
  | {
      job: Job
      step: 'held'
      pointerId: number
      at: number
      isSecondTap: boolean
      isOnChest: boolean
    }
  | { job: Job; step: 'asking' }

interface SosHold {
  isHeld: boolean
  hold: (job: Job, pointerId: number, isOnChest: boolean) => void
  /** For a keyboard or a screen reader, which cannot hold. */
  ask: (job: Job) => void
}
const SosHoldContext = createContext<SosHold | null>(null)

/**
 * The hold belongs to the finger, not to the button. News from the office can put
 * another screen under the finger in the middle of it, and the SOS must still go
 * out. Whatever does stop it asks, so that no try ends in silence.
 */
export function SosHoldProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const { open, callForHelp } = useJobs()
  const [now, setNow] = useState<Try | null>(null)
  const held = now?.step === 'held' ? now : null

  function send(job: Job) {
    setNow(null)
    callForHelp(open.find(({ id }) => id === job.id) ?? job)
    void navigate(`/dispatches/${job.id}/sos`)
  }
  const sendHeld = useEffectEvent(send)
  useEffect(() => {
    if (!held) return
    const timer = setTimeout(() => {
      sendHeld(held.job)
    }, HOLD_MS)
    const stop = ({ pointerId }: PointerEvent) => {
      if (pointerId !== held.pointerId) return
      const isSlip = held.isSecondTap && passed() - held.at < TAP_MS
      setNow(isSlip || held.isOnChest ? null : { job: held.job, step: 'asking' })
    }
    const more = () => {
      if (held.isOnChest) setNow(null)
    }
    // The button may be gone by now, so a long press could open a menu on what is there.
    const noMenu = (event: Event) => {
      event.preventDefault()
    }
    window.addEventListener('pointerdown', more)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('contextmenu', noMenu)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointerdown', more)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('contextmenu', noMenu)
    }
  }, [held])

  const isHeld = held !== null
  const value = useMemo<SosHold>(
    () => ({
      isHeld,
      hold: (job, pointerId, isOnChest) => {
        const how = { isOnChest, isSecondTap: isSecondTap() }
        setNow({ job, step: 'held', pointerId, at: passed(), ...how })
      },
      ask: (job) => {
        setNow({ job, step: 'asking' })
      },
    }),
    [isHeld],
  )
  return (
    <SosHoldContext.Provider value={value}>
      {children}
      {isHeld && (
        // The thumb covers the button.
        <div className={styles.heldBar} aria-hidden="true">
          <Siren size={28} /> SOS: {t('Keep holding')}
        </div>
      )}
      {now?.step === 'asking' && (
        <Sheet
          title={t('Are you in danger?')}
          onClose={() => {
            setNow(null)
          }}
        >
          <SteadyButton
            look="danger"
            icon={Siren}
            onClick={() => {
              send(now.job)
            }}
          >
            {t('Yes, send SOS')}
          </SteadyButton>
        </Sheet>
      )}
    </SosHoldContext.Provider>
  )
}

export function useSosHold(): SosHold {
  const hold = useContext(SosHoldContext)
  if (!hold) throw new Error('useSosHold must be used inside <SosHoldProvider>')
  return hold
}
