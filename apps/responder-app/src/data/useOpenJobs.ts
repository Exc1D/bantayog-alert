import { useCallback, useEffect, useMemo, useState } from 'react'
import { collection, doc, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { db } from '../app/firebase'
import { byConcern, endedByOffice, toJob, type Job } from './job'
import { lastJob, rememberedJobs, rememberJobs, saveSeenJobs, seenJobs } from './seen-jobs'

/** live: what is shown is what the office has. lost: it may be old. */
export type Line = 'live' | 'checking' | 'lost'

const OPEN = ['pending', 'accepted', 'acknowledged', 'en_route', 'on_scene']
const RETRY_MS = 5_000
/** Without a line Firestore keeps quiet for a long time before it says so. */
const PATIENCE_MS = 6_000

interface Answer {
  uid: string
  jobs: Job[]
  /** From the server itself, not from this phone's memory. */
  isLive: boolean
  /** The server has answered at least once. */
  wasLive: boolean
}

export interface OpenJobs {
  jobs: Job[]
  ready: boolean
  line: Line
  wasLive: boolean
}

const remembered = (uid: string): Answer => ({
  ...{ uid, jobs: rememberedJobs(uid), isLive: false, wasLive: false },
})

/**
 * A line that is made new takes a moment, and that is no reason to say "no signal".
 * When the phone itself knows that there is none, it says so at once.
 */
function useSlow(isWaiting: boolean): boolean {
  const [isSlow, setIsSlow] = useState(false)
  useEffect(() => {
    if (!isWaiting) return
    const timer = setTimeout(() => {
      setIsSlow(true)
    }, PATIENCE_MS)
    return () => {
      clearTimeout(timer)
      setIsSlow(false)
    }
  }, [isWaiting])
  return isSlow
}

/** Every job this person has now, live, and from the phone's memory without signal. */
export function useOpenJobs(uid: string): OpenJobs {
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined
    const stop = onSnapshot(
      query(
        collection(db, 'dispatches'),
        where('assignedTo.uid', '==', uid),
        where('status', 'in', OPEN),
        orderBy('dispatchedAt', 'desc'),
      ),
      { includeMetadataChanges: true },
      (snapshot) => {
        const isLive = !snapshot.metadata.fromCache
        const jobs = snapshot.docs.map((d) => toJob(d.id, d.data()))
        if (isLive) rememberJobs(uid, jobs)
        setAnswer((before) => {
          const known = before?.uid === uid ? before : remembered(uid)
          // Without a line Firestore says "nothing". That is not an answer.
          if (!isLive && !known.wasLive) return known
          return { uid, jobs, isLive, wasLive: true }
        })
      },
      (err) => {
        console.error('[jobs] the server refused', err)
        setAnswer((before) => before && { ...before, isLive: false })
        retry = setTimeout(() => {
          setAttempt((n) => n + 1)
        }, RETRY_MS)
      },
    )
    return () => {
      stop()
      clearTimeout(retry)
    }
  }, [uid, attempt])

  // Never show one person's jobs to the next one on the same phone.
  const mine = useMemo(() => (answer?.uid === uid ? answer : remembered(uid)), [answer, uid])
  const jobs = useMemo(() => mine.jobs, [mine])
  const isLive = mine.isLive
  const wasLive = mine.wasLive
  const isSlow = useSlow(!isLive)
  return {
    ...{ jobs, wasLive },
    // An empty memory is not the same as "no job".
    ready: wasLive || jobs.length > 0,
    line: isLive ? 'live' : isSlow ? 'lost' : 'checking',
  }
}

/** Jobs that were open on this phone and are not any more. */
export function useEndedJobs(uid: string, { jobs, line }: OpenJobs) {
  const [ended, setEnded] = useState<Job[]>([])
  const [forgotten, setForgotten] = useState(0)
  const openIds = jobs.map(({ id }) => id).join(' ')

  const forget = useCallback(
    (id: string) => {
      saveSeenJobs(
        uid,
        seenJobs(uid).filter((one) => one !== id),
      )
      setEnded((before) => before.filter((job) => job.id !== id))
      setForgotten((n) => n + 1)
    },
    [uid],
  )

  useEffect(() => {
    // Old news from the phone's memory must not end a job.
    if (line !== 'live') return
    const open = openIds ? openIds.split(' ') : []
    const seen = [...new Set([...seenJobs(uid), ...open])]
    saveSeenJobs(uid, seen)
    const stops = seen
      .filter((id) => !open.includes(id))
      .map((id) =>
        onSnapshot(
          doc(db, 'dispatches', id),
          (snapshot) => {
            const data = snapshot.data()
            const job = data && toJob(id, data)
            // Finished or refused by the responder: they know.
            if (!job || !endedByOffice(job.stage)) {
              saveSeenJobs(
                uid,
                seenJobs(uid).filter((one) => one !== id),
              )
              return
            }
            setEnded((before) => [...before.filter((one) => one.id !== id), job])
          },
          (err) => {
            // It was erased, or is not theirs any more.
            console.warn('[jobs] cannot see how a job ended', err)
          },
        ),
      )
    return () => {
      stops.forEach((stop) => {
        stop()
      })
    }
  }, [uid, line, openIds, forgotten])

  const isOpen = useMemo(() => new Set(openIds.split(' ')), [openIds])
  return {
    ended: useMemo(
      () => ended.filter(({ id }) => !isOpen.has(id)).sort(byConcern(lastJob(uid)?.id)),
      [uid, ended, isOpen],
    ),
    forget,
  }
}
