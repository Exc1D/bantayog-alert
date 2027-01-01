import { useState } from 'react'
import { sendTeams, stopTeam, wasSent, type Unanswered } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { failure } from '../../lib/words'
import { useNotices } from '../../ui/Notices'
import type { Going } from './SentUnsure'

/**
 * Sends people, says exactly who was reached and gives back who may not have been. A way to stop them is offered
 * right away, because a wrong tap here sends a person into danger.
 */
export function useSend(names: (uids: string[]) => string) {
  /** Who may or may not have been reached. Only a call can tell until it is known. */
  const [unsure, setUnsure] = useState<Going | null>(null)
  const { scope } = useLive()
  const notices = useNotices()

  const said = (dispatchIds: string[], text: string) => {
    notices.done(text, {
      label: 'Stop them',
      run: () => Promise.all(dispatchIds.map((id) => stopTeam(id))),
    })
  }

  /** The answer got lost on the way. Look it up instead of guessing. */
  async function findOut(unknown: Unanswered[]): Promise<string[]> {
    const uids = unknown.map(({ uid }) => uid)
    const who = names(uids)
    setUnsure({ uids, who })
    notices.waiting(`We do not know if ${who} got this. Checking…`)
    const found = await Promise.all(unknown.map((one) => wasSent(scope, one)))
    const reached = found.filter((id) => id !== null)
    const missed = unknown.filter((_, i) => found[i] === null).map(({ uid }) => uid)
    if (missed.length > 0) notices.failed(`${names(missed)} was not sent. Send again.`)
    else said(reached, `${who} was sent. It went through.`)
    setUnsure(null)
    return missed
  }

  const send = async (
    incidentId: string,
    uids: string[],
    requestId?: string,
  ): Promise<string[]> => {
    const { sent, failed, unknown } = await sendTeams(incidentId, uids, requestId)
    if (failed.length > 0) {
      const why = failed.map(({ uid, error }) => `${names([uid])} was not sent. ${failure(error)}`)
      const reached = sent.length > 0 ? `${names(sent.map(({ uid }) => uid))} was sent. ` : ''
      notices.failed(reached + why.join(' '))
    }
    const notSent = failed.map(({ uid }) => uid)
    if (unknown.length > 0) return [...notSent, ...(await findOut(unknown))]
    if (notSent.length > 0) return notSent
    said(
      sent.map(({ dispatchId }) => dispatchId),
      `Sent ${names(uids)}.`,
    )
    return []
  }
  return { send, unsure }
}
