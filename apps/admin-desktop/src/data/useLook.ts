import { useCallback, useMemo } from 'react'
import { agencyCode, byDanger, type Incident, type Team } from '../lib/incidents'
import { ownTroubles } from '../lib/cases'
import { isForLevel, lookAt, turnOf, type Look, type Trouble, type Watch } from '../lib/troubles'
import type { Names } from '../lib/words'
import { useLive } from './LiveData'

/** Where an incident stands right now, the same on every screen. */
export function useLook(now: number): (incident: Incident) => Look {
  const { around } = useLive()
  return useCallback((incident) => lookAt(incident, around(incident.id), now), [around, now])
}

/** What the town or the province should be told about right now. */
export function useWatch(now: number): Watch {
  const { scope, townsSeen, line } = useLive()
  const level = scope.level === 'province' ? 'province' : 'town'
  return useMemo(
    () => ({ level, now, townsSeen, lost: line.down }),
    [level, now, townsSeen, line.down],
  )
}

/** What to call a team or an agency on screen. */
export function useNames(): Names {
  const { responder, agencies } = useLive()
  return useMemo(() => {
    const agency = (id: string) => agencyCode(agencies.get(id), id)
    return {
      agency,
      // A town cannot look up staff of another town, so the team carries its own name.
      team: ({ responderUid, agencyId, person }: Parameters<Names['team']>[0]) =>
        responder(responderUid)?.name ??
        (person?.uid === responderUid ? person.name : `The ${agency(agencyId)} team`),
    }
  }, [responder, agencies])
}

interface Troubled {
  id: string
  incident: Pick<Incident, 'id' | 'type' | 'town' | 'barangay'>
  troubles: Trouble[]
  teams: Team[]
  /** A citizen wrote, and this office may read it. */
  written?: Incident
}

/**
 * Every incident this admin has to act on now, worst first. An agency answers
 * only for its own people: what the town was told is the town's business.
 */
export function useTroubled(now: number): Troubled[] {
  const { scope, incidents, writtenAfter, teams, around } = useLive()
  const look = useLook(now)
  const watch = useWatch(now)
  return useMemo(() => {
    if (scope.level === 'agency') {
      return [...new Set(teams.map((team) => team.incidentId))].flatMap((id): Troubled[] => {
        const own = around(id)
        const troubles = ownTroubles(own, now)
        const about = [...own.teams, ...own.sos].find((team) => team.incident)?.incident
        if (troubles.length === 0) return []
        const where = about ?? { type: 'other', town: '', barangay: '' }
        return [{ id, incident: { id, ...where }, troubles, teams: own.teams }]
      })
    }
    const all = [...incidents, ...writtenAfter].sort(byDanger).flatMap((incident): Troubled[] => {
      const troubles = look(incident).troubles.filter((one) => isForLevel(one, incident, watch))
      if (troubles.length === 0) return []
      return [
        {
          id: incident.id,
          incident,
          troubles,
          teams: around(incident.id).teams,
          ...(incident.citizen && { written: incident }),
        },
      ]
    })
    return all.sort((a, b) => turnOf(b.troubles) - turnOf(a.troubles))
  }, [scope, incidents, writtenAfter, teams, around, look, watch, now])
}
