import type { Report } from '../types'

/**
 * The citizen's answers to "Are people trapped? Injured? Why is it urgent?",
 * stored by the server on report_ops.triage. These are the strongest signal
 * an operator has for ordering the queue, so they rank above severity.
 */
export interface LifeSafety {
  trapped: boolean
  injured: boolean
  urgencyReason?: string
}

export function readLifeSafety(triage: unknown): LifeSafety | undefined {
  if (triage === null || typeof triage !== 'object') return undefined
  const t = triage as Record<string, unknown>
  if (typeof t.peopleTrapped !== 'boolean' || typeof t.peopleInjured !== 'boolean') {
    return undefined
  }
  const urgencyReason = typeof t.urgencyReason === 'string' ? t.urgencyReason.trim() : ''
  if (!t.peopleTrapped && !t.peopleInjured && !urgencyReason) return undefined
  return {
    trapped: t.peopleTrapped,
    injured: t.peopleInjured,
    ...(urgencyReason ? { urgencyReason } : {}),
  }
}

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
