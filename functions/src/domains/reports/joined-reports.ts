import { isOnePlace, lifeSafetyFromOps, MAX_LANDMARK } from '@bantayog/shared-validators'

/**
 * One incident, several callers. The report that stays keeps the worst facts of
 * all of them, and what it said itself, so that taking a report out again gives
 * back exactly what was there before.
 *
 * The pin is different: only a person moves it. "The same flood" can be a
 * kilometre wide, and a neighbour's good pin is not where the trapped family is.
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
  /** In doubt because the callers mean different places. */
  disputed?: true
  barangayId?: string
}

/** What one joined report said. Kept in report_ops, never on the public report. */
interface JoinedFacts {
  severity: string
  place: KnownPlace
  triage?: unknown
  /** The pin that is shown is right for these people too. */
  settled?: true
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
    ...(ops.placeDisputed === true && { disputed: true }),
    ...(words(report.barangayId) && { barangayId: words(report.barangayId) }),
  }
}

export const photosOf = (report: Fields): string[] =>
  Array.isArray(report.mediaRefs)
    ? report.mediaRefs.filter((ref): ref is string => typeof ref === 'string')
    : []

export const joinedOf = (ops: Fields): Joined => (ops.joined ?? {}) as Joined

const worst = (severities: string[]): string =>
  WORST_FIRST.find((severity) => severities.includes(severity)) ?? 'medium'

const parts = ({ location, landmark, doubt, disputed, barangayId }: KnownPlace) => [
  location?.lat,
  location?.lng,
  landmark,
  doubt,
  disputed,
  barangayId,
]

/** Exactly the same, so that going from one to the other changes nothing. */
export const isSamePlace = (a: KnownPlace, b: KnownPlace) =>
  JSON.stringify(parts(a)) === JSON.stringify(parts(b))

/** The same place, for deciding whether a joined report agrees with it. */
const isAt = (a: KnownPlace, b: KnownPlace) =>
  isOnePlace({ place: a.location, doubt: a.doubt }, { place: b.location, doubt: b.doubt })

const isInDanger = ({ triage }: JoinedFacts) => {
  const life = lifeSafetyFromOps({ triage })
  return life?.trapped === true || life?.injured === true
}

/** Words about the place are all kept. */
const allWords = (places: KnownPlace[]) =>
  places.reduce((sofar, { landmark }) => {
    if (!landmark || sofar.includes(landmark)) return sofar
    const both = [sofar, landmark].filter(Boolean).join('. ')
    return both.length > MAX_LANDMARK ? sofar : both
  }, '')

/** Joined reports whose pin agrees with this one, or that a person has answered for. */
export const settle = (joined: Joined, isSettled: (one: JoinedFacts) => boolean): Joined =>
  Object.fromEntries(
    Object.entries(joined).map(([id, one]) => {
      const { settled: _, ...said } = one
      return [id, { ...said, ...(isSettled(one) && { settled: true }) }]
    }),
  )

/** The report as it is on its own, without what others added to it. */
export function alone(known: Known): Known {
  return withJoined(known, {})
}

function factsOf(known: Known): JoinedFacts {
  const { report, ops } = alone(known)
  return {
    severity: severityOf(report) ?? 'medium',
    place: placeOf({ report, ops }),
    ...(ops.triage !== undefined && { triage: ops.triage }),
  }
}

/** The place `at`, with the words of others added. In doubt while danger is unsettled. */
function placeWith(at: KnownPlace, joined: Joined, places: KnownPlace[]): KnownPlace {
  const { doubt, disputed, ...rest } = at
  const isOpen = Object.values(joined).some((one) => isInDanger(one) && !one.settled)
  return {
    ...rest,
    landmark: allWords(places),
    doubt: doubt || isOpen,
    ...((disputed === true || (isOpen && !doubt)) && { disputed: true }),
  }
}

/**
 * The report as it must be with exactly these reports joined into it. Its pin is
 * its own, or that of the report a person chose (`placeFrom`). It is in doubt
 * while someone in danger may be at another place.
 */
export function withJoined(
  { report, ops }: Known,
  joining: Joined,
  placeFrom = ops.placeFrom as string | undefined,
): Known {
  const before = joinedOf(ops)
  const now = placeOf({ report, ops })
  const own = (ops.ownPlace as KnownPlace | undefined) ?? now
  const chosen = placeFrom === undefined ? undefined : joining[placeFrom]?.place
  // The answers were about a pin that has gone with its report. Only distance is left.
  const joined =
    placeFrom !== undefined && !chosen ? settle(joining, ({ place }) => isAt(own, place)) : joining
  // Once a person has written the words, only a report that is joined later adds to them.
  const adding = Object.entries(joined).filter(
    ([id]) => ops.ownPlace !== undefined || !(id in before),
  )
  const at = chosen ? { ...chosen, doubt: false } : own
  const place = placeWith(at, joined, [own, ...adding.map(([, one]) => one.place)])
  const isOwn = isSamePlace(place, own)
  const ownSeverity = severityOf(ops) ?? severityOf(report) ?? 'medium'

  const { publicLocation: _, ...rest } = report
  const { ownPlace: __, joined: ___, placeDisputed: ____, placeFrom: _____, ...record } = ops
  return {
    report: {
      ...rest,
      ...(place.location && { publicLocation: place.location }),
      ...(place.barangayId && { barangayId: place.barangayId }),
      severity: worst([ownSeverity, ...Object.values(joined).map(({ severity }) => severity)]),
    },
    ops: {
      ...record,
      severity: ownSeverity,
      nearestLandmark: place.landmark,
      requiresLocationFollowUp: place.doubt,
      ...(place.disputed && { placeDisputed: true }),
      ...(chosen && { placeFrom }),
      ...(Object.keys(joined).length > 0 && { joined }),
      ...(!isOwn && { ownPlace: own }),
    },
  }
}

export const hasSurePin = (known: Known) => {
  const { location, doubt } = placeOf(known)
  return location !== undefined && !doubt
}

type Named = Known & { id: string }

/**
 * Everything the callers said, after `going` is joined into `keep`. `placeFrom`
 * is the report whose pin a person said is right for all of them.
 */
export function joinAll(
  keep: Named,
  going: Named[],
  placeFrom: string | undefined,
): { joined: Joined; from: string | undefined } {
  const here = placeOf(keep)
  const isAnswered = placeFrom !== undefined
  const joined = settle(joinedOf(keep.ops), (one) => isAnswered || one.settled === true)
  for (const one of going) {
    const isSettled = isAnswered || isAt(here, placeOf(one))
    const said = { [one.id]: factsOf(one), ...joinedOf(one.ops) }
    Object.assign(
      joined,
      settle(said, () => isSettled),
    )
  }
  const source = going.find(({ id }) => id === placeFrom)
  // Its pin may be one that was chosen there, from a report joined into it.
  const pin = source?.ops.placeFrom ?? source?.id ?? keep.ops.placeFrom
  return { joined, from: pin as string | undefined }
}
