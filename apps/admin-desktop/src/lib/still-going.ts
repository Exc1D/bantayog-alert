export interface StillGoing {
  /** People who say that it still happens, and people who say that it is over. */
  yes: number
  no: number
  /** The newest answer. */
  at: number
}

/** What was answered to "Is it still happening?". Nothing when nobody did. */
export function toStillGoing(value: unknown): StillGoing | undefined {
  const answers = Object.values((value ?? {}) as Record<string, unknown>).flatMap((one) => {
    const { is, at } = (one ?? {}) as Record<string, unknown>
    return typeof is === 'boolean' && typeof at === 'number' ? [{ is, at }] : []
  })
  if (answers.length === 0) return undefined
  const yes = answers.filter(({ is }) => is).length
  return { yes, no: answers.length - yes, at: Math.max(...answers.map(({ at }) => at)) }
}
