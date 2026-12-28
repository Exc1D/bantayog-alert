import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'
import { recall, remember } from '../lib/remember'

const storeOf = (jobId: string) => `caller:${jobId}`

/** The number must not stay on the phone after the job. */
export const forgetCaller = (jobId: string) => {
  remember(storeOf(jobId), null)
}

/**
 * The caller's number, which only the team that is sent may read. A listener, so
 * it disappears when the caller's data is erased. Kept on the phone while the job
 * is open: a call often still works where data does not.
 */
export function useCallerPhone(jobId: string): string | null {
  const [phone, setPhone] = useState(() => {
    const saved = recall(storeOf(jobId))
    return typeof saved === 'string' ? saved : null
  })
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'dispatch_contacts', jobId),
        (snapshot) => {
          if (snapshot.metadata.fromCache && !snapshot.exists()) return
          const number: unknown = snapshot.data()?.phone
          const next = typeof number === 'string' && number ? number : null
          remember(storeOf(jobId), next)
          setPhone(next)
        },
        (err) => {
          console.error('[caller] cannot read the number', err)
        },
      ),
    [jobId],
  )
  return phone
}
