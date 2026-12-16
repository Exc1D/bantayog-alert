import { useEffect, useState } from 'react'
import { httpsCallable } from 'firebase/functions'
import { fns, hasFirebaseConfig } from '../services/firebase.js'
import { loadReports } from '../services/localForageReports.js'
import type { StatusHistoryEntry } from '../utils/tracking-timeline.js'

// Never ask the server about a report that has not reached it yet.
const LOCAL_ONLY_STATUSES = new Set(['queued', 'draft_inbox'])
// The largest time a JS Date can hold; anything beyond renders "Invalid Date".
const MAX_DATE_MS = 8.64e15

function isDisplayableTime(at: unknown): at is number {
  return typeof at === 'number' && Number.isFinite(at) && Math.abs(at) <= MAX_DATE_MS
}

function readHistory(data: unknown): StatusHistoryEntry[] {
  const history: unknown =
    typeof data === 'object' && data !== null ? (data as { history?: unknown }).history : undefined
  if (!Array.isArray(history)) return []
  return history.filter(
    (entry): entry is StatusHistoryEntry =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as { status?: unknown }).status === 'string' &&
      isDisplayableTime((entry as { at?: unknown }).at),
  )
}

/**
 * When each step of one report happened ("Seen by MDRRMO at 14:02"), for the
 * tracking screen. Fetched again whenever the live status changes so the new
 * step gets its time. A failed lookup costs the dates, never the screen.
 */
export function useReportHistory(
  publicRef: string | undefined,
  status: string | undefined,
): StatusHistoryEntry[] {
  const [loaded, setLoaded] = useState<{ publicRef: string; history: StatusHistoryEntry[] }>()

  useEffect(() => {
    if (!publicRef || !status || LOCAL_ONLY_STATUSES.has(status) || !hasFirebaseConfig()) return
    let cancelled = false
    async function fetchHistory(ref: string): Promise<void> {
      const stored = (await loadReports()).find((report) => report.publicRef === ref)
      if (!stored) return
      // History is opt-in on the server so plain status lookups stay one read.
      const lookup = httpsCallable<{ publicRef: string; secret: string; includeHistory: boolean }>(
        fns(),
        'requestLookup',
      )
      const res = await lookup({ publicRef: ref, secret: stored.secret, includeHistory: true })
      if (!cancelled) setLoaded({ publicRef: ref, history: readHistory(res.data) })
    }
    fetchHistory(publicRef).catch((err: unknown) => {
      console.warn('[useReportHistory] status history unavailable', err)
    })
    return () => {
      cancelled = true
    }
  }, [publicRef, status])

  // Never show another report's steps while this one loads.
  return loaded && loaded.publicRef === publicRef ? loaded.history : []
}
