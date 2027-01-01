import { useEffect, useState } from 'react'
import { httpsCallable } from 'firebase/functions'
import type { TalkMessage } from '@bantayog/shared-validators'
import { savedStory, saveStory, toStory, type ReportStory } from '../lib/story-store.js'
import { fns, hasFirebaseConfig } from '../services/firebase.js'
import { loadReports } from '../services/localForageReports.js'

/** With what was written here while it was on its way. */
function withMine(story: ReportStory, talk: TalkMessage[]): ReportStory {
  const known = new Set(story.talk.map(({ id }) => id))
  const mine = talk.filter(({ id, from }) => from === 'citizen' && !known.has(id))
  return { ...story, talk: [...story.talk, ...mine].sort((a, b) => a.at - b.at) }
}

/** Undefined when this phone may not ask. */
async function fetchStory(publicRef: string): Promise<unknown> {
  const stored = (await loadReports()).find((report) => report.publicRef === publicRef)
  if (!stored) return undefined
  // History is opt-in on the server so plain status lookups stay one read.
  const lookup = httpsCallable<{ publicRef: string; secret: string; includeHistory: boolean }>(
    fns(),
    'requestLookup',
  )
  const res = await lookup({ publicRef, secret: stored.secret, includeHistory: true })
  return res.data ?? {}
}

/** What the server could not read is left out, and then the phone keeps what it has. */
function newest(data: unknown, before: ReportStory): ReportStory {
  const story = toStory(data)
  const history = story.history.length > 0 ? story.history : before.history
  return hasWords(data) ? withMine({ ...story, history }, before.talk) : { ...before, history }
}

const hasWords = (data: unknown) => Array.isArray((data as { talk?: unknown }).talk)

export interface LiveStory extends ReportStory {
  hasFailed: boolean
  retry: () => void
  /** Something this person wrote has arrived. */
  add: (message: TalkMessage) => void
}

/**
 * When each step of one report happened ("Seen by MDRRMO at 14:02") and what was
 * written about it. Fetched again whenever the live status or the time of the last
 * message changes, and when the internet is back. Until then: what this phone has.
 */
export function useReportHistory(
  publicRef = '',
  status: string | undefined,
  talkAt?: number,
): LiveStory {
  const [shown, setShown] = useState(() => ({ publicRef, story: savedStory(publicRef) }))
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState<string>()
  // Never show another report's story while this one loads.
  const story = shown.publicRef === publicRef ? shown.story : savedStory(publicRef)
  const request = [publicRef, status, talkAt, attempt].join()
  const retry = () => {
    setAttempt((before) => before + 1)
  }

  useEffect(() => {
    if (!publicRef || !status || status === 'draft_inbox' || !hasFirebaseConfig()) return
    let cancelled = false
    fetchStory(publicRef)
      .then((data) => {
        if (data === undefined || cancelled) return
        setShown((before) => ({
          publicRef,
          story: newest(
            data,
            before.publicRef === publicRef ? before.story : savedStory(publicRef),
          ),
        }))
        if (!hasWords(data)) setFailed(request)
      })
      .catch((err: unknown) => {
        console.warn('[useReportHistory] status history unavailable', err)
        if (!cancelled) setFailed(request)
      })
    return () => {
      cancelled = true
    }
  }, [publicRef, status, request])

  useEffect(() => {
    if (shown.story.history.length + shown.story.talk.length === 0) return
    saveStory(shown.publicRef, shown.story)
  }, [shown])

  useEffect(() => {
    window.addEventListener('online', retry)
    return () => {
      window.removeEventListener('online', retry)
    }
  }, [])

  const add = (message: TalkMessage) => {
    setShown((before) => ({
      publicRef,
      story: withMine(before.publicRef === publicRef ? before.story : story, [message]),
    }))
  }
  return { ...story, hasFailed: failed === request, retry, add }
}
