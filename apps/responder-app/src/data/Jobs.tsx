import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { forgetCallers } from '../hooks/useCaller'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { needsAnswer, type AskNow } from './ask'
import { renewLine, useDeadLine } from './dead-line'
import { asTold, isOpen, isWorking, withSaved, type Job, type JobNow } from './job'
import { closeAlert } from './lock-screen-answer'
import { keepSending, outbox } from './office'
import type { Saved, Update } from './outbox'
import { dropPhoto, keepSendingPhotos } from './photos'
import { rememberLastJob } from './seen-jobs'
import { useFreeAsk } from './useFreeAsk'
import { useEndedJobs, useOpenJobs, type Line, type OpenJobs } from './useOpenJobs'
import { useSos } from './useSos'

/** A slip can be taken back for this long. */
export const UNDO_MS = 5_000

export interface Asked {
  ask: AskNow
  /** Missing for somebody who is free. */
  job?: JobNow
}

export interface Jobs {
  /** Whose jobs these are. */
  uid: string
  /** The most urgent first: a call that waits for an answer, then the newest. */
  open: JobNow[]
  /** Taken back by the office, and the responder has not said "I know" yet. */
  ended: Job[]
  /** Where they pressed SOS and it is not settled, whatever became of the job. */
  sos: JobNow[]
  /** What the office wants to know from them now, or wants done. */
  asks: Asked[]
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

/** Practice puts its own made-up jobs here. */
export const JobsContext = createContext<Jobs | null>(null)

/** What an alert on the lock screen asks for. */
const ANSWERS: Update['kind'][] = ['accept', 'decline', 'seen', 'answer']
const stopAlert = (jobId: string) => {
  closeAlert(jobId).catch((err: unknown) => {
    console.warn('[alert] could not be closed', err)
  })
}

const byUrgency = (a: JobNow, b: JobNow) =>
  Number(b.now === 'asked') - Number(a.now === 'asked') || b.sentAt - a.sentAt

/** The live line is quiet although the server has news for it: longer than a slow one takes. */
const QUIET_MS = 3_000
const RENEW_AGAIN_MS = 10_000

/**
 * What the server took stays on the screen until the live copy of the job shows it.
 * When that takes too long, the line that brings it is dead, and gets a new one.
 */
function useSettled(live: OpenJobs, sosJobs: Job[], mine: Saved[]) {
  const arrived = useMemo(() => mine.filter((one) => one.arrivedAt !== undefined), [mine])
  useEffect(() => {
    if (live.line !== 'live') return
    const known = new Map([...sosJobs, ...live.jobs].map((job) => [job.id, job]))
    const isShown = (one: Saved) => {
      const job = known.get(one.dispatchId)
      return !job || asTold(job, one) === job
    }
    outbox.settle(arrived.filter(isShown).map(({ id }) => id))
  }, [live, sosJobs, arrived])

  const isBehind = arrived.length > 0
  useEffect(() => {
    if (!isBehind) return
    let timer = setTimeout(renew, QUIET_MS)
    function renew() {
      renewLine()
      timer = setTimeout(renew, RENEW_AGAIN_MS)
    }
    return () => {
      clearTimeout(timer)
    }
  }, [isBehind])
}

/** The jobs as this person sees them, and what they said about jobs that are over. */
function useMine({ jobs }: OpenJobs, mine: Saved[]) {
  return useMemo(() => {
    const open = jobs
      .map((job) => withSaved(job, mine))
      // The server has the end of it, and the list from the server is older than that.
      .filter(({ stage }) => isOpen(stage))
      .sort(byUrgency)
    const ids = open.map(({ id }) => id)
    const isNew = ({ arrivedAt }: Saved) => arrivedAt === undefined
    return { open, loose: mine.filter((one) => !ids.includes(one.dispatchId) && isNew(one)) }
  }, [jobs, mine])
}

/** On a job the question stands on the job. Whoever is free has it on their own record. */
function useAsks(uid: string, { ready }: OpenJobs, open: JobNow[], mine: Saved[]) {
  const working = useMemo(() => open.filter(({ now }) => isWorking(now)), [open])
  const free = useFreeAsk(uid, ready && working.length === 0, mine)
  return useMemo(() => {
    const onJobs = working.flatMap((job) => (job.ask ? [{ ask: job.ask, job }] : []))
    const all: Asked[] = free ? [{ ask: free }] : onJobs
    return all.filter(({ ask }) => needsAnswer(ask))
  }, [working, free])
}

/** Taken back, the photo that went with it is not sent either. */
function undo(ids: string[]) {
  outbox
    .all()
    .filter(({ id }) => ids.includes(id))
    .forEach(({ update }) => {
      if ('photoUploadId' in update && update.photoUploadId) dropPhoto(update.photoUploadId)
    })
  outbox.undo(ids)
}

/** What this phone keeps about jobs, and what it must not keep. */
function useUpkeep(uid: string, open: JobNow[], line: Line) {
  const working = open.find(({ now }) => isWorking(now))
  useEffect(() => {
    if (working) rememberLastJob(uid, working)
  }, [uid, working])

  const openIds = open.map(({ id }) => id).join(' ')
  useEffect(() => {
    if (line === 'live') forgetCallers(openIds.split(' '))
  }, [line, openIds])
}

function useSending(uid: string, isDead: boolean) {
  // Again at once when the line is back.
  useEffect(() => keepSending(uid), [uid, isDead])
  useEffect(() => keepSendingPhotos(uid), [uid, isDead])
}

/** The one place that knows what this responder has to do. */
export function JobsProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const saved = useSyncExternalStore(outbox.subscribe, outbox.all)
  const live = useOpenJobs(uid)
  const { ended, forget } = useEndedJobs(uid, live)
  const online = useOnlineStatus()
  const isDead = useDeadLine()
  useSending(uid, isDead)

  const mine = useMemo(() => saved.filter((one) => one.uid === uid), [saved, uid])

  const { open, loose } = useMine(live, mine)
  const asks = useAsks(uid, live, open, mine)
  useUpkeep(uid, open, live.line)
  const { sos, sosJobs, callForHelp, closeSos } = useSos(uid, open, mine)
  useSettled(live, sosJobs, mine)

  const tell = useCallback<Jobs['tell']>(
    (jobId, updates, options) => {
      if (updates.some(({ kind }) => ANSWERS.includes(kind))) stopAlert(jobId)
      const callAt = live.jobs.find(({ id }) => id === jobId)?.sentAt
      return outbox.add(uid, jobId, updates, { ...options, callAt })
    },
    [uid, live.jobs],
  )
  const know = useCallback(
    (jobId: string) => {
      outbox.forget(uid, jobId)
      forget(jobId)
      stopAlert(jobId)
    },
    [uid, forget],
  )
  const jobs = useMemo<Jobs>(
    () => ({
      ...{ uid, open, ended, sos, asks, loose, tell, undo, know, callForHelp, closeSos },
      ready: live.ready,
      line: online && !isDead ? live.line : 'lost',
    }),
    [uid, open, ended, sos, asks, loose, tell, know, callForHelp, closeSos, live, online, isDead],
  )
  return <JobsContext.Provider value={jobs}>{children}</JobsContext.Provider>
}

/** The job they are on, if there is one. */
export const useRunningJob = () => useJobs().open.find(({ now }) => isWorking(now))

export function useJobs(): Jobs {
  const jobs = useContext(JobsContext)
  if (!jobs) throw new Error('useJobs must be used inside <JobsProvider>')
  return jobs
}
