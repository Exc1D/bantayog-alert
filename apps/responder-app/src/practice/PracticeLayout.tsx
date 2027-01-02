import { useCallback, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { X } from 'lucide-react'
import { JobsContext, useJobs, type Jobs } from '../data/Jobs'
import { isOpen, PRACTICE_JOB } from '../data/job'
import { useMe } from '../data/useMe'
import { useNow } from '../hooks/useNow'
import { Interrupts } from '../job/Interrupts'
import { sosState } from '../job/sos'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import {
  add,
  begin,
  coach,
  jobOf,
  pressSos,
  readAnswer,
  step,
  takeBack,
  type Practice,
} from './office'
import type { DrillId } from './patches'
import { practiceStarts } from './running'
import styles from './Practice.module.css'

interface PracticeContext {
  practice: Practice | null
  start: (drill: DrillId) => void
}
export const usePractice = () => useOutletContext<PracticeContext>()

const TICK_MS = 250
const JOB = `/dispatches/${PRACTICE_JOB}`

/**
 * Practice runs the real screens on a made-up job. It sits inside the real app, so a
 * real call takes the whole screen away from it, and it is gone.
 */
export function PracticeLayout() {
  const uid = useOutletContext<string>()
  const { me } = useMe(uid)
  const real = useJobs()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [practice, setPractice] = useState<Practice | null>(null)
  const start = (drill: DrillId) => {
    setPractice(begin(drill, Date.now(), me?.townId))
    void navigate(JOB)
  }
  const context: PracticeContext = { practice, start }
  // Nobody plays while they, or a call, need this phone.
  if (real.open.length + real.sos.length > 0) return <Navigate to="/" replace />
  if (!pathname.startsWith(JOB)) return <Outlet context={context} />
  if (!practice) return <Navigate to="/practice" replace />
  return (
    <PracticeJobs practice={practice} hasSignal={real.line !== 'lost'} onChange={setPractice}>
      <Interrupts>
        <Outlet context={context} />
      </Interrupts>
    </PracticeJobs>
  )
}

interface PracticeJobsProps {
  practice: Practice
  /** For real: without it nobody can call them out of this. */
  hasSignal: boolean
  onChange: (edit: (p: Practice | null) => Practice | null) => void
  children: ReactNode
}

function PracticeJobs({ practice, hasSignal, onChange, children }: PracticeJobsProps) {
  useEffect(practiceStarts, [])
  const change = useCallback(
    (edit: (p: Practice) => Practice) => {
      onChange((p) => p && edit(p))
    },
    [onChange],
  )
  useEffect(() => {
    const timer = setInterval(() => {
      change((p) => step(p, Date.now()))
    }, TICK_MS)
    return () => {
      clearInterval(timer)
    }
  }, [change])

  const jobs = useMemo<Jobs>(() => {
    const job = jobOf(practice)
    return {
      ...{
        uid: PRACTICE_JOB,
        ended: [],
        loose: [],
        ask: undefined,
        rollCall: undefined,
        ready: true,
      },
      open: isOpen(job.stage) ? [job] : [],
      sos: sosState(job) === 'none' ? [] : [job],
      line: practice.lostAt === undefined && hasSignal ? 'live' : 'lost',
      tell: (_id, updates, { undoFor } = {}) => {
        change((p) => add(p, updates, Date.now(), undoFor))
        return []
      },
      undo: (ids) => {
        change((p) => takeBack(p, ids))
      },
      know: () => undefined,
      callForHelp: () => {
        change((p) => pressSos(p, Date.now()))
      },
      closeSos: () => {
        readAnswer(practice)
      },
    }
  }, [practice, hasSignal, change])

  return (
    <JobsContext.Provider value={jobs}>
      <NoWayOut practice={practice} hasSignal={hasSignal}>
        {children}
      </NoWayOut>
    </JobsContext.Provider>
  )
}

const NOT_OPENED: Words = 'Practice: this would open the phone or the map.'
const REAL_DANGER: Words = 'In real danger? Stop the practice, then call 911.'
const NO_SIGNAL: Words = 'Your phone has no signal for real. The office cannot call you now.'

/** The buttons to call and to open the map look real here, and must reach nobody. */
function NoWayOut({ practice, hasSignal, children }: Omit<PracticeJobsProps, 'onChange'>) {
  // What the coach says follows what they read, which is kept outside of the state.
  useNow(1_000)
  const [note, setNote] = useState<Words | null>(null)
  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => {
      setNote(null)
    }, 4_000)
    return () => {
      clearTimeout(timer)
    }
  }, [note])
  const stop = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest('a') : null
    if (!link || link.origin === window.location.origin) return
    event.preventDefault()
    setNote(link.href === 'tel:911' ? REAL_DANGER : NOT_OPENED)
  }
  return (
    // Not a button: it only stops the links inside it, for a keyboard as well.
    <div className={styles.practice} onClickCapture={stop}>
      <Band says={hasSignal ? (note ?? coach(practice)) : NO_SIGNAL} />
      {children}
    </div>
  )
}

/** Always there, so that nobody can take one for the other. */
function Band({ says }: { says: Words }) {
  const navigate = useNavigate()
  return (
    <div className={styles.band}>
      <div>
        <strong>{t('PRACTICE. Nobody is called.')}</strong>
        <p role="status">{t(says)}</p>
      </div>
      <button
        type="button"
        aria-label={t('Stop the practice')}
        onClick={() => void navigate('/practice', { replace: true })}
      >
        <X size={26} aria-hidden="true" />
      </button>
    </div>
  )
}
