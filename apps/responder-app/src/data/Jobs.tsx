import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { forgetCaller } from '../hooks/useCallerPhone'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { stageNow, type Job, type Stage } from './job'
import { keepSending, outbox } from './office'
import type { Saved, Update } from './outbox'
import { useEndedJobs, useOpenJobs, type Line } from './useOpenJobs'

/** For what they saw, which belongs to no job. */
export const NO_JOB = 'none'

/** A slip can be taken back for this long. */
export const UNDO_MS = 5_000

export interface JobNow extends Job {
  /** Where the responder stands by their own word. */
  now: Stage
  /** What the office does not have yet, oldest first. */
  waiting: Saved[]
  /** What the office did not take. */
  refused: Saved[]
}

interface Jobs {
  /** The most urgent first: a call that waits for an answer, then the newest. */
  open: JobNow[]
  /** Taken back by the office, and the responder has not said "I know" yet. */
  ended: Job[]
  /** Updates of a job that is not open any more. */
  loose: Saved[]
  /** False until there is something true to show. */
  ready: boolean
  line: Line
  tell: (jobId: string, updates: Update[], options?: { undoFor?: number }) => string[]
  undo: (ids: string[]) => void
  /** They read that the job is over, or what the office did not take. */
  know: (jobId: string) => void
}

const JobsContext = createContext<Jobs | null>(null)

const byUrgency = (a: JobNow, b: JobNow) =>
  Number(b.now === 'asked') - Number(a.now === 'asked') || b.sentAt - a.sentAt

/** The one place that knows what this responder has to do. */
export function JobsProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const saved = useSyncExternalStore(outbox.subscribe, outbox.all)
  const live = useOpenJobs(uid)
  const { ended, forget } = useEndedJobs(uid, live)
  const online = useOnlineStatus()

  useEffect(() => keepSending(uid), [uid])

  const open = useMemo(() => {
    const mine = saved.filter((one) => one.uid === uid)
    return live.jobs
      .map((job): JobNow => {
        const its = mine.filter(({ dispatchId }) => dispatchId === job.id)
        const waiting = its.filter(({ isRefused }) => !isRefused)
        const refused = its.filter(({ isRefused }) => isRefused)
        return { ...job, now: stageNow(job, waiting), waiting, refused }
      })
      .sort(byUrgency)
  }, [live.jobs, saved, uid])

  const loose = useMemo(() => {
    const openIds = live.jobs.map(({ id }) => id)
    return saved.filter((one) => one.uid === uid && !openIds.includes(one.dispatchId))
  }, [live.jobs, saved, uid])

  const tell = useCallback<Jobs['tell']>(
    (jobId, updates, options) => outbox.add(uid, jobId, updates, options),
    [uid],
  )
  const know = useCallback(
    (jobId: string) => {
      outbox.forget(uid, jobId)
      forgetCaller(jobId)
      forget(jobId)
    },
    [uid, forget],
  )

  const jobs = useMemo<Jobs>(
    () => ({
      ...{ open, ended, loose, tell, know, undo: outbox.undo, ready: live.ready },
      line: online ? live.line : 'lost',
    }),
    [open, loose, tell, know, live.ready, live.line, ended, online],
  )
  return <JobsContext.Provider value={jobs}>{children}</JobsContext.Provider>
}

export function useJobs(): Jobs {
  const jobs = useContext(JobsContext)
  if (!jobs) throw new Error('useJobs must be used inside <JobsProvider>')
  return jobs
}
