import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useToast } from '../../hooks/useToast.js'
import { stopFrom } from '../../lib/posting-stop.js'
import { createSituationUpdate, type SituationUpdate } from '../../services/situation-updates.js'
import { CONDITIONS } from './conditions.js'
import { topicOf } from './group-posts.js'

/** Long enough to notice a wrong tap, short enough to forget about. */
const UNDO_MS = 5000

export type Agreement = 'none' | 'undoable' | 'said'

/**
 * "Same here" in one tap. The post waits a moment so a wrong tap can be taken
 * back; after that, or when the person moves on, it is sent exactly once.
 */
export function useAgree(
  updates: readonly SituationUpdate[],
  myUid: string | null,
): {
  agreementWith: (update: SituationUpdate) => Agreement
  agree: (update: SituationUpdate) => void
  undo: () => void
} {
  const { t } = useLanguage()
  const { toast } = useToast()
  const [undoable, setUndoable] = useState<string | null>(null)
  const [sent, setSent] = useState<readonly string[]>([])
  const waiting = useRef<{ update: SituationUpdate; timer: ReturnType<typeof setTimeout> } | null>(
    null,
  )

  async function send(update: SituationUpdate): Promise<void> {
    const topic = topicOf(update)
    const { hazardType, labelKey } = CONDITIONS[update.condition]
    setSent((topics) => [...topics, topic])
    try {
      await createSituationUpdate({
        municipalityId: update.municipalityId,
        municipalityLabel: update.municipalityLabel,
        hazardType,
        condition: update.condition,
        body: t(labelKey),
      })
    } catch (err: unknown) {
      console.error('Failed to agree with a neighbor', err)
      setSent((topics) => topics.filter((other) => other !== topic))
      const stop = stopFrom(err)
      const said = stop
        ? `${t('feed.stopped.title', { office: stop.office })} ${t('feed.stopped.reports')}`
        : t('feed.notice.postFailed')
      toast(said, 'error')
    }
  }

  /** Takes the waiting tap off the clock, so nothing can send it twice. */
  function takeWaiting(): SituationUpdate | null {
    const update = waiting.current?.update ?? null
    clearTimeout(waiting.current?.timer)
    waiting.current = null
    setUndoable(null)
    return update
  }

  function sendWaiting(): void {
    const update = takeWaiting()
    if (update) void send(update)
  }

  const sendWaitingRef = useRef(sendWaiting)
  useEffect(() => {
    sendWaitingRef.current = sendWaiting
  })
  // Leaving the tab is not taking it back.
  useEffect(
    () => () => {
      sendWaitingRef.current()
    },
    [],
  )

  return {
    agreementWith: (update) => {
      const topic = topicOf(update)
      if (topic === undoable) return 'undoable'
      const isMine = updates.some((other) => other.authorUid === myUid && topicOf(other) === topic)
      return isMine || sent.includes(topic) ? 'said' : 'none'
    },
    agree: (update) => {
      sendWaiting()
      setUndoable(topicOf(update))
      waiting.current = {
        update,
        timer: setTimeout(() => {
          sendWaitingRef.current()
        }, UNDO_MS),
      }
    },
    undo: () => {
      takeWaiting()
    },
  }
}
