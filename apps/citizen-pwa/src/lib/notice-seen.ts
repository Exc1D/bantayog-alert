import type { MyReport } from '../components/MapTab/types.js'
import { readFromPhone, saveToPhone } from './phone-store.js'

const STORAGE_KEY = 'bantayog_responder_notice_seen'
/** Nobody has more reports than this that still change. */
const KEPT = 40

export function readSeen(): string[] {
  const saved = readFromPhone(STORAGE_KEY)
  return Array.isArray(saved) ? saved.filter((one) => typeof one === 'string') : []
}

/** Gives back everything seen so far, this included. */
export function markSeen(notice: string): string[] {
  const seen = readSeen()
  if (seen.includes(notice)) return seen
  const next = [...seen, notice].slice(-KEPT)
  saveToPhone(STORAGE_KEY, next)
  return next
}

/** Each message of the office is news once. */
export const officeWordsId = ({ publicRef, officeWroteAt = 0 }: MyReport) =>
  `${publicRef}:${String(officeWroteAt)}`

export function markOfficeWordsSeen(report: MyReport): void {
  if (report.officeWroteAt) markSeen(officeWordsId(report))
}
