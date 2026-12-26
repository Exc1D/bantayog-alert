import { MAX_LANDMARK } from '@bantayog/shared-validators'

/**
 * One incident, several callers. The report that stays keeps the worst facts and
 * the best pin of all of them, and what it said itself, so that taking a report
 * out again gives back exactly what was there before.
 */

type Fields = Record<string, unknown>

/** A report and the office's own record of it, always changed together. */
export interface Known {
  report: Fields
  ops: Fields
}

export interface KnownPlace {
  location?: { lat: number; lng: number }
  landmark: string
  /** The pin still has to be confirmed. */
  doubt: boolean
}

/** What one joined report said. Kept in report_ops, never on the public report. */
interface JoinedFacts {
  severity: string
  place: KnownPlace
  triage?: unknown
}

export type Joined = Record<string, JoinedFacts>

const WORST_FIRST = ['high', 'medium', 'low']

const words = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const severityOf = (record: Fields) => WORST_FIRST.find((severity) => severity === record.severity)

export function placeOf({ report, ops }: Known): KnownPlace {
  const { lat, lng } = (report.publicLocation ?? {}) as { lat?: unknown; lng?: unknown }
  return {
    ...(typeof lat === 'number' && typeof lng === 'number' && { location: { lat, lng } }),
    landmark: words(ops.nearestLandmark),
    doubt: ops.requiresLocationFollowUp === true,
  }
}

export const photosOf = (report: Fields): string[] =>
  Array.isArray(report.mediaRefs)
    ? report.mediaRefs.filter((ref): ref is string => typeof ref === 'string')
    : []

export const joinedOf = (ops: Fields): Joined => (ops.joined ?? {}) as Joined

const worst = (severities: string[]): string =>
  WORST_FIRST.find((severity) => severities.includes(severity)) ?? 'medium'

/** A sure pin wins over one in doubt. Words about the place are all kept. */
function bestPlace(own: KnownPlace, others: KnownPlace[]): KnownPlace {
  const sure = own.doubt ? others.find(({ doubt, location }) => !doubt && location) : undefined
  const landmark = [own, ...others].reduce((sofar, one) => {
    if (!one.landmark || sofar.includes(one.landmark)) return sofar
    const both = [sofar, one.landmark].filter(Boolean).join('. ')
    return both.length > MAX_LANDMARK ? sofar : both
  }, '')
  return { ...own, ...(sure && { location: sure.location, doubt: false }), landmark }
}

/** The report as it is on its own, without what others added to it. */
export function alone(known: Known): Known {
  return withJoined(known, {})
}

export function factsOf(known: Known): JoinedFacts {
  const { report, ops } = alone(known)
  return {
    severity: severityOf(report) ?? 'medium',
    place: placeOf({ report, ops }),
    ...(ops.triage !== undefined && { triage: ops.triage }),
  }
}

/**
 * The report as it must be with exactly these reports joined into it. Once a
 * person has set the place, only a report that is joined later can add to it.
 */
export function withJoined({ report, ops }: Known, joined: Joined): Known {
  const before = joinedOf(ops)
  const ownPlace = ops.ownPlace as KnownPlace | undefined
  const now = placeOf({ report, ops })
  const adding = Object.entries(joined).filter(([id]) => ownPlace !== undefined || !(id in before))
  const own = ownPlace ?? now
  const place = bestPlace(
    own,
    adding.map(([, one]) => one.place),
  )
  const isOwn = JSON.stringify(place) === JSON.stringify(own)
  const ownSeverity = severityOf(ops) ?? severityOf(report) ?? 'medium'

  const { publicLocation: _, ...rest } = report
  const { ownPlace: __, joined: ___, ...record } = ops
  return {
    report: {
      ...rest,
      ...(place.location && { publicLocation: place.location }),
      severity: worst([ownSeverity, ...Object.values(joined).map(({ severity }) => severity)]),
    },
    ops: {
      ...record,
      severity: ownSeverity,
      nearestLandmark: place.landmark,
      requiresLocationFollowUp: place.doubt,
      ...(Object.keys(joined).length > 0 && { joined }),
      ...(!isOwn && { ownPlace: own }),
    },
  }
}
