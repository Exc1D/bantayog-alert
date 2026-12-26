import { callBack, sendTeams } from '../../data/actions'
import { failure } from '../../lib/words'
import { useNotices } from '../../ui/Notices'

const ANSWER_SOON = 'They must answer soon. You will be told if they do not.'

/**
 * Sends people and says exactly who was reached. Calling back is offered right
 * away, because a wrong tap here sends a person into danger.
 */
export function useSend(names: (uids: string[]) => string) {
  const notices = useNotices()
  return async (incidentId: string, uids: string[], requestId?: string): Promise<boolean> => {
    const { sent, failed } = await sendTeams(incidentId, uids, requestId)
    if (failed.length > 0) {
      const why = failed.map(({ uid, error }) => `${names([uid])} was not sent. ${failure(error)}`)
      const reached = sent.length > 0 ? `${names(sent.map(({ uid }) => uid))} was sent. ` : ''
      notices.failed(reached + why.join(' '))
      return sent.length > 0
    }
    notices.done(`Sent ${names(uids)}. ${ANSWER_SOON}`, {
      label: 'Call back',
      run: () => Promise.all(sent.map(({ dispatchId }) => callBack(dispatchId))),
    })
    return true
  }
}
