import localforage from 'localforage'
import type { ReportType, Severity } from '@bantayog/shared-types'
import { forgetStory } from '../lib/story-store.js'

export interface StoredReport {
  publicRef: string
  secret: string
  reportType: ReportType
  severity: Severity
  lat: number
  lng: number
  submittedAt: number
  reportId?: string
  municipalityLabel?: string
}

const KEY = 'bantayog:reports:v1'
const REPORT_TYPES = new Set<ReportType>([
  'flood',
  'fire',
  'earthquake',
  'typhoon',
  'landslide',
  'storm_surge',
  'medical',
  'accident',
  'structural',
  'security',
  'other',
])
const SEVERITIES = new Set<Severity>(['low', 'medium', 'high'])

let writeQueue: Promise<void> = Promise.resolve()

function enqueueWrite(task: () => Promise<void>): Promise<void> {
  writeQueue = writeQueue.then(task, task)
  return writeQueue
}

function isStoredReport(value: unknown): value is StoredReport {
  if (!value || typeof value !== 'object') return false
  const report = value as Record<string, unknown>
  const lat = report.lat
  const lng = report.lng
  const submittedAt = report.submittedAt
  return (
    typeof report.publicRef === 'string' &&
    typeof report.secret === 'string' &&
    typeof report.reportType === 'string' &&
    REPORT_TYPES.has(report.reportType as ReportType) &&
    typeof report.severity === 'string' &&
    SEVERITIES.has(report.severity as Severity) &&
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    typeof submittedAt === 'number' &&
    Number.isFinite(submittedAt) &&
    (report.reportId === undefined || typeof report.reportId === 'string')
  )
}

export async function loadReports(): Promise<StoredReport[]> {
  try {
    const raw = await localforage.getItem<unknown>(KEY)
    if (raw === null) return []
    if (!Array.isArray(raw)) return []
    const valid = raw.filter(isStoredReport)
    if (valid.length < raw.length) {
      console.warn(`[loadReports] skipped ${String(raw.length - valid.length)} invalid entr(ies)`)
    }
    return valid
  } catch (err: unknown) {
    console.error('Failed to load reports from localforage', err)
    return []
  }
}

export async function saveReport(report: Omit<StoredReport, 'reportId'>): Promise<void> {
  await enqueueWrite(async () => {
    const all = await loadReports()
    const idx = all.findIndex((r) => r.publicRef === report.publicRef)
    if (idx >= 0) {
      const existing = all[idx]
      all[idx] = { ...existing, ...report }
    } else {
      all.push(report)
    }
    await localforage.setItem(KEY, all)
  })
}

export async function updateReportId(publicRef: string, reportId: string): Promise<void> {
  await enqueueWrite(async () => {
    const all = await loadReports()
    const idx = all.findIndex((r) => r.publicRef === publicRef)
    if (idx < 0) return
    const existing = all[idx]
    if (!existing) return
    all[idx] = { ...existing, reportId }
    await localforage.setItem(KEY, all)
  })
}

export async function deleteReport(publicRef: string): Promise<void> {
  await enqueueWrite(async () => {
    const all = await loadReports()
    const filtered = all.filter((r) => r.publicRef !== publicRef)
    await localforage.setItem(KEY, filtered)
  })
  forgetStory(publicRef)
  window.dispatchEvent(new Event('bantayog:report-saved'))
}

export async function forgetAllReports(): Promise<void> {
  for (const { publicRef } of await loadReports()) forgetStory(publicRef)
  // Also what could not be read: it has their place and their code.
  await enqueueWrite(() => localforage.removeItem(KEY))
  window.dispatchEvent(new Event('bantayog:report-saved'))
}
