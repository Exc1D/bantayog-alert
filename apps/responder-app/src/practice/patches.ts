import { recall, remember } from '../lib/remember'

export type DrillId = 'cat' | 'carabao' | 'kite' | 'tricycle' | 'geese'

/** isSharp: they could still say where it was. */
export type Patches = Partial<Record<DrillId, { isSharp: boolean }>>

const STORE = 'patches'

/** What was earned in practice. It never counts real jobs: nobody should want more of those. */
export const patchesOf = () => (recall(STORE) ?? {}) as Patches

export function earn(id: DrillId, isSharp: boolean): void {
  const before = patchesOf()
  remember(STORE, { ...before, [id]: { isSharp: isSharp || before[id]?.isSharp === true } })
}
