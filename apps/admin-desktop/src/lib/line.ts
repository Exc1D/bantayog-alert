/** How well this screen hears the server. */
export interface Line {
  /** The last moment we know that nothing was missed. */
  heardAt: number
  down: boolean
}

/**
 * Set on whatever waits for an answer when the answer could be there without us
 * knowing: `checking` for a moment around every deadline, `lost` while the line
 * is down. "Did not answer" may only be said without it.
 */
export type Unheard = 'checking' | 'lost'

export function withLine<T>(items: T[], deadlineOf: (item: T) => number | undefined, line: Line) {
  const unheard: Unheard = line.down ? 'lost' : 'checking'
  return items.map((item) => ((deadlineOf(item) ?? 0) > line.heardAt ? { ...item, unheard } : item))
}
