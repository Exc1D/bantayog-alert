import { useEffect, useState } from 'react'
import { httpsCallable } from 'firebase/functions'
import { talkOf, type TalkMessage } from '@bantayog/shared-validators'
import { fns, hasFirebaseConfig } from '../services/firebase.js'
import { loadReports } from '../services/localForageReports.js'
import type { StatusHistoryEntry } from '../utils/tracking-timeline.js'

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

/** What only the office can tell about one report. */
export interface ReportStory {
  history: StatusHistoryEntry[]
  /** What the office and this person wrote, oldest first. */
  talk: TalkMessage[]
  /** When the office last read or wrote something. */
  officeSeenAt?: number
}

const NOTHING_YET: ReportStory = { history: [], talk: [] }

function readStory(data: unknown): ReportStory {
  const { talk, officeSeenAt } = (data ?? {}) as Record<string, unknown>
  return {
    history: readHistory(data),
    talk: talkOf(talk).filter(({ at }) => isDisplayableTime(at)),
    ...(isDisplayableTime(officeSeenAt) && { officeSeenAt }),
  }
}

/**
 * When each step of one report happened ("Seen by MDRRMO at 14:02") and what was
 * written about it, for the tracking screen. Fetched again whenever the live status
 * or the time of the last message changes. A failed lookup costs these, never the screen.
 */
export function useReportHistory(
  publicRef: string | undefined,
  status: string | undefined,
  talkAt?: number,
): ReportStory {
  const [loaded, setLoaded] = useState<{ publicRef: string; story: ReportStory }>()

  useEffect(() => {
    if (!publicRef || !status || status === 'draft_inbox' || !hasFirebaseConfig()) return
    let cancelled = false
    async function fetchStory(ref: string): Promise<void> {
      const stored = (await loadReports()).find((report) => report.publicRef === ref)
      if (!stored) return
      // History is opt-in on the server so plain status lookups stay one read.
      const lookup = httpsCallable<{ publicRef: string; secret: string; includeHistory: boolean }>(
        fns(),
        'requestLookup',
      )
      const res = await lookup({ publicRef: ref, secret: stored.secret, includeHistory: true })
      if (!cancelled) setLoaded({ publicRef: ref, story: readStory(res.data) })
    }
    fetchStory(publicRef).catch((err: unknown) => {
      console.warn('[useReportHistory] status history unavailable', err)
    })
    return () => {
      cancelled = true
    }
  }, [publicRef, status, talkAt])

  // Never show another report's story while this one loads.
  return loaded && loaded.publicRef === publicRef ? loaded.story : NOTHING_YET
}
