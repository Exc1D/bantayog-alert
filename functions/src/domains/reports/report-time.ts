import type { DocumentData } from 'firebase-admin/firestore'

/** Some writers store a Timestamp, others milliseconds. */
export function millis(value: unknown): number {
  if (typeof value === 'number') return value
  const { toMillis } = (value ?? {}) as { toMillis?: () => number }
  return toMillis ? toMillis.call(value) : 0
}

/** When someone first told us, counting the reports joined into this one. */
export const reportedAt = (report: DocumentData | undefined): number =>
  millis(report?.firstReportedAt ?? report?.submittedAt ?? report?.createdAt)
