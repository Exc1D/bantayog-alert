import { callables } from '../services/callables'
import { useRead } from './useRead'

/** How many phones ring for each town. */
export function usePhonesReady() {
  return useRead('phones that ring', () => callables.phonesReady({}))
}

/** For a warning in these towns. None: in the whole province. Who sends it must know that we do not know. */
export function usePhonesThatRing(townIds: string[]): number | 'counting' | 'unknown' {
  const { value: ready, failing, refused } = usePhonesReady()
  if (!ready) return failing || refused ? 'unknown' : 'counting'
  const ids = townIds.length > 0 ? townIds : Object.keys(ready.towns)
  return ids.reduce((sum, id) => sum + (ready.towns[id] ?? 0), ready.anywhere)
}
