import { useRef, useState } from 'react'
import { httpsCallable } from 'firebase/functions'
import type { TalkMessage } from '@bantayog/shared-validators'
import { fns } from '../services/firebase.js'
import { loadReports } from '../services/localForageReports.js'
import type { MessageKey } from '../utils/translations.js'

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

/** Sends what this person says about their own report, and keeps what has arrived. */
export function useWriteToOffice(publicRef: string) {
  const [sent, setSent] = useState<TalkMessage[]>([])
  const [isSending, setSending] = useState(false)
  const [problem, setProblem] = useState<MessageKey | null>(null)
  // The same words keep their id, so trying again never writes them twice.
  const tried = useRef<{ words: string; id: string } | null>(null)

  async function write(said: Said): Promise<boolean> {
    const id = tried.current?.words === said.words ? tried.current.id : crypto.randomUUID()
    tried.current = { words: said.words, id }
    setSending(true)
    setProblem(null)
    try {
      const stored = (await loadReports()).find((report) => report.publicRef === publicRef)
      if (!stored) throw new Error('This report is not on this phone')
      const call = httpsCallable<ToServer, { at: number }>(fns(), 'writeToOffice')
      const { data } = await call({ publicRef, secret: stored.secret, id, ...said })
      tried.current = null
      setSent((before) => [...before, { id, from: 'citizen', kind: 'words', at: data.at, ...said }])
      return true
    } catch (err: unknown) {
      console.warn('[useWriteToOffice] not sent', err)
      setProblem(problemFor(err))
      return false
    } finally {
      setSending(false)
    }
  }

  return { sent, isSending, problem, write }
}
