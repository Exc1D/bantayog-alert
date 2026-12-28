import { useCallback, useEffect, useMemo, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'
import { rememberClosed, rememberPressed, sosState } from '../job/sos'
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

function takeBackSos({ refused }: JobNow) {
  outbox.undo(refused.filter(({ update }) => update.kind === 'sos').map(({ id }) => id))
}

export function useSos(uid: string, open: JobNow[], mine: Saved[]) {
  const { jobs: sosJobs, keep, drop } = useSosJobs(uid)
  const sos = useMemo(() => {
    const others = sosJobs.filter(({ id }) => !open.some((job) => job.id === id))
    const all = [...open, ...others.map((job) => withSaved(job, mine))]
    return all.filter((job) => sosState(job) !== 'none')
  }, [open, sosJobs, mine])

  const callForHelp = useCallback(
    (job: JobNow) => {
      // Pressed twice, it is still one SOS.
      if (['sending', 'open'].includes(sosState(job))) return
      takeBackSos(job)
      rememberPressed(job)
      keep(job)
      outbox.add(uid, job.id, [{ kind: 'sos' }])
    },
    [uid, keep],
  )
  const closeSos = useCallback(
    (job: JobNow) => {
      rememberClosed(job)
      takeBackSos(job)
      drop(job.id)
    },
    [drop],
  )
  return { sos, callForHelp, closeSos }
}
