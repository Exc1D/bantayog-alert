import { useState } from 'react'
import type { FlagReason } from '@bantayog/shared-validators'
import { readFromPhone, saveToPhone } from '../../lib/phone-store.js'
import { reportSituationUpdate, type SituationUpdate } from '../../services/situation-updates.js'

const STORAGE_KEY = 'bantayog_flagged_posts'
/** Posts leave the feed after a day, so nobody gets near this. */
const MOST_KEPT = 100

export type Flagging = 'none' | 'sending' | 'failed' | 'done'

function savedIds(): string[] {
  const saved = readFromPhone(STORAGE_KEY)
  return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []
}

/** Flagging one post for the office, and what became of it. Remembered on this phone. */
export function useFlag() {
  const [asking, ask] = useState<SituationUpdate | null>(null)
  const [flagged, setFlagged] = useState(savedIds)
  const [sending, setSending] = useState<readonly string[]>([])
  /** What they said, so that trying again does not ask again. */
  const [failed, setFailed] = useState<Partial<Record<string, FlagReason>>>({})

  async function flag({ id }: SituationUpdate, why: FlagReason): Promise<void> {
    ask(null)
    setFailed((all) => ({ ...all, [id]: undefined }))
    setSending((ids) => [...ids, id])
    try {
      await reportSituationUpdate(id, why)
      const ids = [id, ...savedIds()].slice(0, MOST_KEPT)
      saveToPhone(STORAGE_KEY, ids)
      setFlagged((all) => [id, ...all])
    } catch (err: unknown) {
      console.error('Failed to flag a post', err)
      setFailed((all) => ({ ...all, [id]: why }))
    } finally {
      setSending((ids) => ids.filter((other) => other !== id))
    }
  }

  return {
    asking,
    ask,
    flag,
    flaggingOf: ({ id }: SituationUpdate): Flagging => {
      if (flagged.includes(id)) return 'done'
      if (sending.includes(id)) return 'sending'
      return failed[id] ? 'failed' : 'none'
    },
    tryAgain: (post: SituationUpdate) => {
      const why = failed[post.id]
      if (why) void flag(post, why)
    },
  }
}
