const SAYS = ['yes', 'no', 'unknown', 'wrote', 'waiting', 'called', 'not_asked'] as const
export type Says = (typeof SAYS)[number]

/** One person who was asked. `id` is their own report. */
export interface AskedPerson {
  id: string
  is: Says
  at: number
  /** They told it to the office in a call. */
  byPhone?: true
  /** Nobody picked up when the office called. */
  noPickUpAt?: number
  /** The last button about them can be taken back. */
  canUndo?: true
}

/** How many people say what to "Do you still need help there?" */
export interface AskedAll extends Record<Says, number> {
  /** 0 when the office only called, and wrote to nobody. */
  askedAt: number
  /** The newest answer. Nothing while nobody has answered. */
  answeredAt?: number
  /** Of everybody who is still silent, or of everybody there: when nobody picked up. */
  noPickUpAt?: number
  /** Every single person told the office in a call that no help is needed. */
  isNoByPhone: boolean
  people: AskedPerson[]
}

const SILENT: readonly Says[] = ['waiting', 'called', 'not_asked']
export const isSilent = ({ is }: AskedPerson) => SILENT.includes(is)
const isSays = (value: unknown): value is Says => (SAYS as readonly unknown[]).includes(value)
const isTime = (value: unknown): value is number => typeof value === 'number'

const newest = (times: number[]) => (times.length > 0 ? Math.max(...times) : undefined)

/** Nothing when nobody there was asked. */
export function toAskedAll(value: unknown): AskedAll | undefined {
  const all = Object.entries((value ?? {}) as Record<string, unknown>).flatMap(
    ([id, one]): AskedPerson[] => {
      const { is, at, noPickUpAt, byPhone, last } = (one ?? {}) as Record<string, unknown>
      if (!isSays(is) || !isTime(at)) return []
      return [
        {
          id,
          is,
          at,
          ...(byPhone === true && { byPhone }),
          ...(isTime(noPickUpAt) && { noPickUpAt }),
          ...(last !== undefined && { canUndo: true }),
        },
      ]
    },
  )
  if (all.length === 0) return undefined
  const counts = { yes: 0, no: 0, unknown: 0, wrote: 0, waiting: 0, called: 0, not_asked: 0 }
  for (const { is } of all) counts[is] += 1
  const answeredAt = newest(all.filter((one) => !isSilent(one)).map(({ at }) => at))
  const silent = all.filter(isSilent)
  const asked = all.filter(({ is }) => is !== 'not_asked').map(({ at }) => at)
  // While one of them was not called yet, somebody can still be reached.
  const tried = silent.length > 0 ? silent : all
  const noPickUpAt = tried.every((one) => one.noPickUpAt !== undefined)
    ? newest(tried.flatMap((one) => one.noPickUpAt ?? []))
    : undefined
  return {
    ...counts,
    askedAt: Math.min(...(asked.length > 0 ? asked : [0])),
    ...(answeredAt !== undefined && { answeredAt }),
    ...(noPickUpAt !== undefined && { noPickUpAt }),
    isNoByPhone: all.every(({ is, byPhone }) => is === 'no' && byPhone === true),
    people: all,
  }
}
