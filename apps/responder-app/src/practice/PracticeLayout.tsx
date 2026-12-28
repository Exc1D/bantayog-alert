import { useCallback, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { X } from 'lucide-react'
import { JobsContext, useJobs, type Jobs } from '../data/Jobs'
import { isOpen, PRACTICE_JOB } from '../data/job'
import { useMe } from '../data/useMe'
import { useNow } from '../hooks/useNow'
import { Interrupts } from '../job/Interrupts'
import { sosState } from '../job/sos'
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
  if (real.open.length > 0) return <Navigate to="/" replace />
  if (!pathname.startsWith(JOB)) return <Outlet context={context} />
  if (!practice) return <Navigate to="/practice" replace />
  return (
    <PracticeJobs practice={practice} onChange={setPractice}>
      <Interrupts>
        <Outlet context={context} />
      </Interrupts>
    </PracticeJobs>
  )
}

interface PracticeJobsProps {
  practice: Practice
  onChange: (edit: (p: Practice | null) => Practice | null) => void
  children: ReactNode
}

function PracticeJobs({ practice, onChange, children }: PracticeJobsProps) {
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
      ...{ uid: PRACTICE_JOB, ended: [], loose: [], ask: undefined, ready: true },
      open: isOpen(job.stage) ? [job] : [],
      sos: sosState(job) === 'none' ? [] : [job],
      line: practice.lostAt === undefined ? 'live' : 'lost',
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
  }, [practice, change])

  return (
    <JobsContext.Provider value={jobs}>
      <NoWayOut>
        <Band practice={practice} />
        {children}
      </NoWayOut>
    </JobsContext.Provider>
  )
}

/** The buttons to call and to open the map look real here, and must reach nobody. */
function NoWayOut({ children }: { children: ReactNode }) {
  const [wasStopped, setWasStopped] = useState(false)
  useEffect(() => {
    if (!wasStopped) return
    const timer = setTimeout(() => {
      setWasStopped(false)
    }, 3_000)
    return () => {
      clearTimeout(timer)
    }
  }, [wasStopped])
  const stop = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest('a') : null
    if (!link || link.origin === window.location.origin) return
    event.preventDefault()
    setWasStopped(true)
  }
  return (
    // Not a button: it only stops the links inside it, for a keyboard as well.
    <div className={styles.practice} onClickCapture={stop}>
      {children}
      {wasStopped && (
        <p className={styles.toast} role="status">
          {t('Practice: this would open the phone or the map.')}
        </p>
      )}
    </div>
  )
}

/** Always there, so that nobody can take one for the other. */
function Band({ practice }: { practice: Practice }) {
  const navigate = useNavigate()
  // What the coach says follows what they read, which is kept outside of the state.
  useNow(1_000)
  return (
    <div className={styles.band}>
      <div>
        <strong>{t('PRACTICE. Nobody is called.')}</strong>
        <p role="status">{t(coach(practice))}</p>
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
