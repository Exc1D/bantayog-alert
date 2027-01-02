import { callables } from '../services/callables'
import { useRead } from './useRead'

/** How many phones ring for each town. Undefined while that is not known. */
export function usePhonesReady() {
  return useRead('phones that ring', () => callables.phonesReady({})).value
}

/** For a warning in these towns. None: in the whole province. */
export function usePhonesThatRing(townIds: string[]): number | undefined {
  const ready = usePhonesReady()
  if (!ready) return undefined
  const ids = townIds.length > 0 ? townIds : Object.keys(ready.towns)
  return ids.reduce((sum, id) => sum + (ready.towns[id] ?? 0), ready.anywhere)
}
