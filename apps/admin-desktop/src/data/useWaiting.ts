import { useMemo } from 'react'
import { requestState } from '../lib/incidents'
import { callingForHelp, helpKey } from '../lib/roll-call'
import { alarmKeys, isRinging, troubleKey } from '../lib/troubles'
import { useLive } from './LiveData'
import { useLook, useTroubled, useWatch } from './useLook'
import { useNow } from './useNow'

/** What is waiting for a person, and what should ring until someone looks. */
export function useWaiting(): { waiting: number; keys: string[]; arrivals: string[] } {
  const { scope, incidents, writtenAfter, requests, responders } = useLive()
  const now = useNow()
  const look = useLook(now)
  const troubled = useTroubled(now)
  const watch = useWatch(now)
  return useMemo(() => {
    const help = callingForHelp(responders).map(helpKey)
    if (scope.level === 'agency') {
      const asked = requests.filter((request) => requestState(request, now) === 'pending')
      const wrong = troubled.flatMap(({ id, troubles }) =>
        troubles
          .filter((trouble) => isRinging(trouble, now))
          .map((trouble) => troubleKey(id, trouble)),
      )
      const keys = [...help, ...asked.map((request) => request.id), ...wrong]
      const waiting = new Set([
        ...asked.map((request) => request.incidentId),
        ...troubled.map(({ id }) => id),
      ])
      return { waiting: waiting.size, keys, arrivals: [] }
    }
    const looked = [...incidents, ...writtenAfter].map((incident) => ({
      incident,
      look: look(incident),
    }))
    return {
      waiting: looked.filter(({ look: { group } }) => ['act', 'check', 'send'].includes(group))
        .length,
      keys: [...help, ...looked.flatMap((one) => alarmKeys(one.incident, one.look, watch))],
      arrivals: scope.level === 'town' ? incidents.map((incident) => incident.id) : [],
    }
  }, [scope, incidents, writtenAfter, requests, responders, troubled, look, watch, now])
}
