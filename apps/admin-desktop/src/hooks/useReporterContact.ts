import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'

const RETRY_MS = 5_000

interface Numbers {
  contactPhone?: string | null
  phonesBefore?: string[] | null
}

interface Contact {
  /** Null when no number was given, or it was erased. Undefined until the server has answered. */
  value: string | null | undefined
  /** The numbers before somebody changed it or took it out, newest first, to put one back. */
  before: string[]
  /** This account may not read it. */
  refused: boolean
}

/**
 * The citizen's callback number for one report, from report_private (readable
 * only by the report's municipal admin). Lets the operator call to verify
 * ("Is the family still on the roof?") before dispatching. A listener: a colleague
 * may correct the number while this page is open, and the wrong one must go.
 */
export function useReporterContact(reportId: string): Contact {
  const [known, setKnown] = useState<Contact & { id: string }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined
    const stop = onSnapshot(
      doc(db, 'report_private', reportId),
      { includeMetadataChanges: true },
      (snapshot) => {
        // Nothing in memory does not mean that they gave no number.
        if (!snapshot.exists() && snapshot.metadata.fromCache) return
        const { contactPhone: value, phonesBefore: before } = (snapshot.data() ?? {}) as Numbers
        setKnown({
          id: reportId,
          value: value ?? null,
          before: before ?? [],
          refused: false,
        })
      },
      (err) => {
        console.warn('[caller]', reportId, err)
        const refused = err.code === 'permission-denied'
        if (refused) setKnown({ id: reportId, value: undefined, before: [], refused })
        else
          retry = setTimeout(() => {
            setAttempt((n) => n + 1)
          }, RETRY_MS)
      },
    )
    return () => {
      stop()
      clearTimeout(retry)
    }
  }, [reportId, attempt])
  // Never show one person's number under another incident.
  return known?.id === reportId ? known : { value: undefined, before: [], refused: false }
}
