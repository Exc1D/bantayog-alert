import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { forgetCaller } from '../hooks/useCaller'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useDeadLine } from './dead-line'
import { isWorking, withSaved, type Job, type JobNow } from './job'
import { closeAlert } from './lock-screen-answer'
import { keepSending, outbox } from './office'
import type { Saved, Update } from './outbox'
import { rememberLastJob } from './seen-jobs'
import { useEndedJobs, useOpenJobs, type Line } from './useOpenJobs'
import { useSos } from './useSos'

/** For what they saw, which belongs to no job. */
export const NO_JOB = 'none'

/** A slip can be taken back for this long. */
export const UNDO_MS = 5_000

interface Jobs {
  /** Whose jobs these are. */
  uid: string
  /** The most urgent first: a call that waits for an answer, then the newest. */
  open: JobNow[]
  /** Taken back by the office, and the responder has not said "I know" yet. */
  ended: Job[]
  /** Where they pressed SOS and it is not settled, whatever became of the job. */
  sos: JobNow[]
  /** Updates of a job that is not open any more. */
  loose: Saved[]
  /** False until there is something true to show. */
  ready: boolean
  line: Line
  tell: (jobId: string, updates: Update[], options?: { undoFor?: number }) => string[]
  undo: (ids: string[]) => void
  /** They read that the job is over, or what the office did not take. */
  know: (jobId: string) => void
  callForHelp: (job: Job) => void
  /** They read the answer to their SOS, or it never got there and they are safe. */
  closeSos: (job: JobNow) => void
}

const JobsContext = createContext<Jobs | null>(null)

const stopAlert = (jobId: string) => {
  closeAlert(jobId).catch((err: unknown) => {
    console.warn('[alert] could not be closed', err)
  })
}

const byUrgency = (a: JobNow, b: JobNow) =>
  Number(b.now === 'asked') - Number(a.now === 'asked') || b.sentAt - a.sentAt

/** The one place that knows what this responder has to do. */
export function JobsProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const saved = useSyncExternalStore(outbox.subscribe, outbox.all)
  const live = useOpenJobs(uid)
  const { ended, forget } = useEndedJobs(uid, live)
  const online = useOnlineStatus()
  const isDead = useDeadLine()

  // Again at once when the line is back.
  useEffect(() => keepSending(uid), [uid, isDead])

  const mine = useMemo(() => saved.filter((one) => one.uid === uid), [saved, uid])

  const open = useMemo(
    () => live.jobs.map((job) => withSaved(job, mine)).sort(byUrgency),
    [live.jobs, mine],
  )
  const { sos, callForHelp, closeSos } = useSos(uid, open, mine)
  const working = open.find(({ now }) => isWorking(now))
  useEffect(() => {
    if (working) rememberLastJob(uid, working)
  }, [uid, working])

  const loose = useMemo(() => {
    const openIds = live.jobs.map(({ id }) => id)
    return mine.filter((one) => !openIds.includes(one.dispatchId))
  }, [live.jobs, mine])

  const tell = useCallback<Jobs['tell']>(
    (jobId, updates, options) => {
      if (updates.some(({ kind }) => kind === 'accept' || kind === 'decline')) stopAlert(jobId)
      return outbox.add(uid, jobId, updates, options)
    },
    [uid],
  )
  const know = useCallback(
    (jobId: string) => {
      outbox.forget(uid, jobId)
      forgetCaller(jobId)
      forget(jobId)
      stopAlert(jobId)
    },
    [uid, forget],
  )
  const jobs = useMemo<Jobs>(
    () => ({
      ...{ uid, open, ended, sos, loose, tell, know, callForHelp, closeSos },
      ...{ undo: outbox.undo, ready: live.ready },
      line: online && !isDead ? live.line : 'lost',
    }),
    [uid, open, ended, sos, loose, tell, know, callForHelp, closeSos, live, online, isDead],
  )
  return <JobsContext.Provider value={jobs}>{children}</JobsContext.Provider>
}

export function useJobs(): Jobs {
  const jobs = useContext(JobsContext)
  if (!jobs) throw new Error('useJobs must be used inside <JobsProvider>')
  return jobs
}
