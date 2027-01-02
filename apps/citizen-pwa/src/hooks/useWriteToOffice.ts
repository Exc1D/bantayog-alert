import { useState } from 'react'
import { httpsCallable } from 'firebase/functions'
import { fns } from '../services/firebase.js'
import { savedTry, saveTry } from '../lib/story-store.js'
import { loadReports } from '../services/localForageReports.js'
import type { MessageKey } from '../utils/translations.js'
import type { LiveStory } from './useReportHistory.js'

interface Said {
  words: string
  /** Their answer to "Is the problem solved?" */
  isSolved?: boolean
}

interface ToServer extends Said {
  publicRef: string
  secret: string
  id: string
}

function problemFor(err: unknown): MessageKey {
  const code = String((err as { code?: unknown } | null)?.code)
  return code.endsWith('resource-exhausted') ? 'talk.tooMany' : 'talk.failed'
}

/** Sends what this person says about their own report. */
export function useWriteToOffice(publicRef: string, { talk, add }: LiveStory) {
  const [isSending, setSending] = useState(false)
  const [problem, setProblem] = useState<MessageKey | null>(null)
  async function write(said: Said): Promise<boolean> {
    // The same words keep their id, so trying again never writes them twice.
    const tried = savedTry(publicRef)
    const isAgain = tried?.words === said.words && !talk.some(({ id }) => id === tried.id)
    const id = isAgain ? tried.id : crypto.randomUUID()
    saveTry(publicRef, { words: said.words, id })
    setSending(true)
    setProblem(null)
    try {
      const stored = (await loadReports()).find((report) => report.publicRef === publicRef)
      if (!stored) throw new Error('This report is not on this phone')
      const call = httpsCallable<ToServer, { at: number }>(fns(), 'writeToOffice')
      const { data } = await call({ publicRef, secret: stored.secret, id, ...said })
      saveTry(publicRef, null)
      add({ id, from: 'citizen', kind: 'words', at: data.at, ...said })
      return true
    } catch (err: unknown) {
      console.warn('[useWriteToOffice] not sent', err)
      setProblem(problemFor(err))
      return false
    } finally {
      setSending(false)
    }
  }

  return { isSending, problem, write }
}
