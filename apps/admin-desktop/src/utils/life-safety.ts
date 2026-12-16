import { lifeSafetyFromTriage, type DispatchLifeSafety } from '@bantayog/shared-validators'
import type { Report } from '../types'

/**
 * The citizen's answers about people at risk (trapped, injured, how many,
 * who is vulnerable, where they are), stored by the server on
 * report_ops.triage. The strongest signal an operator has for ordering the
 * queue, so they rank above severity. Same rule and shape as the responder
 * brief, so admin and responder never disagree about a report.
 */
export type LifeSafety = DispatchLifeSafety

export const readLifeSafety = lifeSafetyFromTriage

const SEVERITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }

function lifeSafetyRank(report: Report): number {
  if (report.lifeSafety?.trapped) return 0
  if (report.lifeSafety?.injured) return 1
  return 2
}

function waitingSince(report: Report): number {
  const millis = Date.parse(report.createdAt)
  // Unknown time sorts last rather than jumping the queue.
  return Number.isFinite(millis) ? millis : Number.POSITIVE_INFINITY
}

/** Trapped, then injured, then severity, then whoever has waited longest. */
export function compareTriagePriority(a: Report, b: Report): number {
  return (
    lifeSafetyRank(a) - lifeSafetyRank(b) ||
    (SEVERITY_RANK[a.severity] ?? 4) - (SEVERITY_RANK[b.severity] ?? 4) ||
    waitingSince(a) - waitingSince(b)
  )
}
