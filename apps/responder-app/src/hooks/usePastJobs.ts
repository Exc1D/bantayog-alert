import { useEffect, useState } from 'react'
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { db } from '../app/firebase'
import { toJob, type Job } from '../data/job'

const OVER = ['resolved', 'declined', 'timed_out', 'cancelled', 'superseded', 'unable_to_complete']

/** Read once: what is over does not change. */
export function usePastJobs(uid: string) {
  const [jobs, setJobs] = useState<Job[]>([])
  const [state, setState] = useState<'loading' | 'here' | 'failed'>('loading')
  useEffect(() => {
    let isOver = false
    getDocs(
      query(
        collection(db, 'dispatches'),
        where('assignedTo.uid', '==', uid),
        where('status', 'in', OVER),
        orderBy('dispatchedAt', 'desc'),
        limit(20),
      ),
    )
      .then((found) => {
        if (isOver) return
        setJobs(found.docs.map((d) => toJob(d.id, d.data())))
        setState(found.metadata.fromCache ? 'failed' : 'here')
      })
      .catch((err: unknown) => {
        console.error('[past jobs] could not load', err)
        if (!isOver) setState('failed')
      })
    return () => {
      isOver = true
    }
  }, [uid])
  return { jobs, state }
}
