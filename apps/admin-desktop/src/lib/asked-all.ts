const SAYS = ['yes', 'no', 'unknown', 'wrote', 'waiting', 'called'] as const
type Says = (typeof SAYS)[number]

/** How many people say what to "Do you still need help there?" */
export interface AskedAll extends Record<Says, number> {
  askedAt: number
  /** The newest answer. Nothing while nobody has answered. */
  answeredAt?: number
}

const SILENT: readonly Says[] = ['waiting', 'called']
const isSays = (value: unknown): value is Says => (SAYS as readonly unknown[]).includes(value)

/** Nothing when nobody there was asked. */
export function toAskedAll(value: unknown): AskedAll | undefined {
  const all = Object.values((value ?? {}) as Record<string, unknown>).flatMap((one) => {
    const { is, at } = (one ?? {}) as Record<string, unknown>
    return isSays(is) && typeof at === 'number' ? [{ is, at }] : []
  })
  if (all.length === 0) return undefined
  const counts = { yes: 0, no: 0, unknown: 0, wrote: 0, waiting: 0, called: 0 }
  for (const { is } of all) counts[is] += 1
  const answers = all.filter(({ is }) => !SILENT.includes(is)).map(({ at }) => at)
  return {
    ...counts,
    askedAt: Math.min(...all.map(({ at }) => at)),
    ...(answers.length > 0 && { answeredAt: Math.max(...answers) }),
  }
}
