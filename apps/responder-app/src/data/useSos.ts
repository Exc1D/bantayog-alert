import { useCallback, useEffect, useMemo, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'
import { rememberClosed, rememberPressed, SAFE, saidSafe, sosState } from '../job/sos'
import { toJob, withSaved, type Job, type JobNow } from './job'
import { outbox } from './office'
import type { Saved } from './outbox'
import { rememberedSosJobs, rememberSosJobs } from './seen-jobs'

/**
 * The jobs this person pressed SOS on. They stay until the office has answered,
 * also when the job itself is finished, called off or given to someone else.
 */
function useSosJobs(uid: string) {
  const [jobs, setJobs] = useState<Job[]>(() => rememberedSosJobs(uid))
  const ids = jobs.map(({ id }) => id).join(' ')

  const change = useCallback(
    (edit: (jobs: Job[]) => Job[]) => {
      const next = edit(rememberedSosJobs(uid))
      rememberSosJobs(uid, next)
      setJobs(next)
    },
    [uid],
  )
  const keep = useCallback(
    (job: Job) => {
      change((all) => [...all.filter(({ id }) => id !== job.id), job])
    },
    [change],
  )
  const drop = useCallback(
    (jobId: string) => {
      change((all) => all.filter(({ id }) => id !== jobId))
    },
    [change],
  )

  useEffect(() => {
    const stops = ids
      .split(' ')
      .filter(Boolean)
      .map((id) =>
        onSnapshot(
          doc(db, 'dispatches', id),
          (snapshot) => {
            const data = snapshot.data()
            if (data) keep(toJob(id, data))
          },
          (err) => {
            console.warn('[sos] cannot see the job of this SOS', err)
          },
        ),
      )
    return () => {
      stops.forEach((stop) => {
        stop()
      })
    }
  }, [ids, keep])

  return { jobs, keep, drop }
}

const isSos = ({ update }: Saved) => update.kind === 'sos'
const isSafe = ({ update }: Saved) => update.kind === 'say' && update.text === SAFE
const takeBack = (saved: Saved[]) => {
  outbox.undo(saved.map(({ id }) => id))
}

export function useSos(uid: string, open: JobNow[], mine: Saved[]) {
  const { jobs: sosJobs, keep, drop } = useSosJobs(uid)
  const sos = useMemo(() => {
    const others = sosJobs.filter(({ id }) => !open.some((job) => job.id === id))
    const all = [...open, ...others.map((job) => withSaved(job, mine))]
    return all.filter((job) => sosState(job) !== 'none')
  }, [open, sosJobs, mine])

  const callForHelp = useCallback(
    (job: Job) => {
      const now = withSaved(job, mine)
      const state = sosState(now)
      const isAgain = state === 'open' && saidSafe(now)
      // Pressed twice, it is still one SOS. After "I am safe" it is a new one.
      if (state === 'sending' || (state === 'open' && !isAgain)) return
      takeBack([...now.refused.filter(isSos), ...now.waiting.filter(isSafe)])
      rememberPressed(job)
      keep(job)
      outbox.add(uid, job.id, [{ kind: 'sos', ...(isAgain && { isAgain }) }])
    },
    [uid, mine, keep],
  )
  const closeSos = useCallback(
    (job: JobNow) => {
      rememberClosed(job)
      takeBack(job.refused.filter(isSos))
      drop(job.id)
    },
    [drop],
  )
  return { sos, sosJobs, callForHelp, closeSos }
}
