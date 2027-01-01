import { TOWNS } from '../lib/scope'
import { useLive } from './LiveData'

/** The towns this admin looks after. */
export function useMyTowns(): string[] {
  const { scope } = useLive()
  return scope.level === 'town' ? [scope.townId] : TOWNS.map((town) => town.id)
}
