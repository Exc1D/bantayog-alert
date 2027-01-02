import type { ReportType, Severity, ReportStatus } from '@bantayog/shared-types'

export interface PublicIncident {
  id: string
  reportType: ReportType
  severity: Severity
  status: ReportStatus
  barangayId: string
  municipalityLabel: string
  publicLocation: { lat: number; lng: number }
  submittedAt: number
  verifiedAt?: number
  featuredMediaUrls?: string[]
}

export interface MyReport {
  publicRef: string
  reportType: ReportType
  severity: Severity
  lat: number
  lng: number
  submittedAt: number
  id?: string
  status: ReportStatus
  municipalityLabel?: string
  lastStatusAt?: number
  /** When the office last wrote to this person about it, and when it last read or wrote anything. */
  officeWroteAt?: number
  talkAt?: number
}

export interface Filters {
  municipality: string // '' = show all municipalities
}
