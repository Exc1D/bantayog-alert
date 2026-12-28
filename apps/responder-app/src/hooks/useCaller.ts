import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'
import { PRACTICE_JOB } from '../data/job'
import { forgetAll, recall, remember } from '../lib/remember'

const STORE = 'caller:'
const storeOf = (jobId: string) => STORE + jobId

/** Nothing about a caller stays on the phone after the job, however it ended. */
export const forgetCallers = (openJobs: string[] = []) => {
  forgetAll(STORE, openJobs.map(storeOf))
}

interface Caller {
  phone: string | null
  /** What they wrote. */
  words: string | null
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : null)
function toCaller(value: unknown): Caller {
  const { phone, words } = (value ?? {}) as { phone?: unknown; words?: unknown }
  return { phone: text(phone), words: text(words) }
}

/**
 * The caller's number and words, which only the team that is sent may read. A
 * listener, so they disappear when the caller's data is erased. Kept on the phone
 * while the job is open: a call often still works where data does not.
 */
export function useCaller(jobId: string): Caller {
  const [caller, setCaller] = useState(() => toCaller(recall(storeOf(jobId))))
  useEffect(() => {
    if (jobId === PRACTICE_JOB) return
    return onSnapshot(
      doc(db, 'dispatch_contacts', jobId),
      (snapshot) => {
        if (snapshot.metadata.fromCache && !snapshot.exists()) return
        const next = toCaller(snapshot.data())
        remember(storeOf(jobId), next.phone || next.words ? next : null)
        setCaller(next)
      },
      (err) => {
        console.error('[caller] cannot read the number', err)
      },
    )
  }, [jobId])
  return caller
}
