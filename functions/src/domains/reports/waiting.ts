import { FieldValue, type DocumentData } from 'firebase-admin/firestore'

/**
 * What an incident shows while somebody waits for the office. Several people can
 * wait on one incident: each of them has to be read before it goes quiet.
 */
export interface Waiting {
  waits: true
  since: number
  /** The reports of the people who wrote. */
  from: string[]
  /** Those of them who say that the problem is not solved. */
  notSolved?: string[]
}

const waitingOn = (report: DocumentData | undefined) => report?.citizen as Waiting | undefined

/** The same person does not ring the office again before this time is over. */
const RING_AGAIN_MS = 5 * 60_000

/** Rings the office. What they wrote a moment ago rang already. */
export function withWords(
  report: DocumentData,
  { reportId, at, isSolved }: { reportId: string; at: number; isSolved?: boolean | undefined },
): Waiting {
  const old = waitingOn(report)
  const notSolved = [...(old?.notSolved ?? []), ...(isSolved === false ? [reportId] : [])]
  return {
    waits: true,
    since: old && at - old.since < RING_AGAIN_MS ? old.since : at,
    from: [...new Set([...(old?.from ?? []), reportId])],
    ...(notSolved.length > 0 && { notSolved: [...new Set(notSolved)] }),
  }
}

/** They were read, or nothing is left to do for them. */
export function withoutWaiting(reportId: string, report: DocumentData): Waiting | FieldValue {
  const waiting = waitingOn(report)
  const from = (waiting?.from ?? []).filter((id) => id !== reportId)
  if (!waiting || from.length === 0) return FieldValue.delete()
  const { notSolved: before = [], ...rest } = waiting
  const notSolved = before.filter((id) => id !== reportId)
  return { ...rest, from, ...(notSolved.length > 0 && { notSolved }) }
}

/** Whoever waited on a report that is joined into another waits on that one now. */
export function waitingTogether(reports: DocumentData[]): { citizen?: Waiting } {
  const all = reports.flatMap((report) => waitingOn(report) ?? [])
  if (all.length === 0) return {}
  const notSolved = all.flatMap((one) => one.notSolved ?? [])
  return {
    citizen: {
      waits: true,
      since: Math.min(...all.map(({ since }) => since)),
      from: [...new Set(all.flatMap(({ from }) => from))],
      ...(notSolved.length > 0 && { notSolved: [...new Set(notSolved)] }),
    },
  }
}

/** A report that stands on its own again takes its own waiting along. */
export function waitingApart(
  reportId: string,
  kept: DocumentData | undefined,
): { its: { citizen?: Waiting }; stays: { citizen?: Waiting | FieldValue } } {
  const waiting = waitingOn(kept)
  if (!kept || !waiting?.from.includes(reportId)) return { its: {}, stays: {} }
  const { since, notSolved = [] } = waiting
  return {
    its: {
      citizen: {
        ...{ waits: true, since, from: [reportId] },
        ...(notSolved.includes(reportId) && { notSolved: [reportId] }),
      },
    },
    stays: { citizen: withoutWaiting(reportId, kept) },
  }
}
