const SAYS = ['yes', 'no', 'unknown', 'wrote', 'waiting', 'called'] as const
type Says = (typeof SAYS)[number]

/** One person who was asked. `id` is their own report. */
export interface AskedPerson {
  id: string
  is: Says
  at: number
  /** Nobody picked up when the office called. */
  noPickUpAt?: number
}

/** How many people say what to "Do you still need help there?" */
export interface AskedAll extends Record<Says, number> {
  askedAt: number
  /** The newest answer. Nothing while nobody has answered. */
  answeredAt?: number
  /** Of everybody who is still silent: when nobody picked up. */
  noPickUpAt?: number
  /** Somebody there told the office in a call that no help is needed. */
  isNoByPhone: boolean
  people: AskedPerson[]
}

const SILENT: readonly Says[] = ['waiting', 'called']
export const isSilent = ({ is }: AskedPerson) => SILENT.includes(is)
const isSays = (value: unknown): value is Says => (SAYS as readonly unknown[]).includes(value)
const isTime = (value: unknown): value is number => typeof value === 'number'

const newest = (times: number[]) => (times.length > 0 ? Math.max(...times) : undefined)

/** Nothing when nobody there was asked. */
export function toAskedAll(value: unknown): AskedAll | undefined {
  const all = Object.entries((value ?? {}) as Record<string, unknown>).flatMap(([id, one]) => {
    const { is, at, noPickUpAt, byPhone } = (one ?? {}) as Record<string, unknown>
    if (!isSays(is) || !isTime(at)) return []
    return [{ id, is, at, byPhone: byPhone === true, ...(isTime(noPickUpAt) && { noPickUpAt }) }]
  })
  if (all.length === 0) return undefined
  const counts = { yes: 0, no: 0, unknown: 0, wrote: 0, waiting: 0, called: 0 }
  for (const { is } of all) counts[is] += 1
  const answeredAt = newest(all.filter((one) => !isSilent(one)).map(({ at }) => at))
  const silent = all.filter(isSilent)
  // While one of them was not called yet, somebody can still be reached.
  const noPickUpAt = silent.every((one) => one.noPickUpAt !== undefined)
    ? newest(silent.flatMap((one) => one.noPickUpAt ?? []))
    : undefined
  return {
    ...counts,
    askedAt: Math.min(...all.map(({ at }) => at)),
    ...(answeredAt !== undefined && { answeredAt }),
    ...(noPickUpAt !== undefined && { noPickUpAt }),
    isNoByPhone: all.some(({ is, byPhone }) => is === 'no' && byPhone),
    people: all.map(({ byPhone: _, ...person }) => person),
  }
}
