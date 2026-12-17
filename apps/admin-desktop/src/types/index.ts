import type { Severity, ReportType, ReportStatus } from '@bantayog/shared-types'
import type { LifeSafety } from '../utils/life-safety'
export type { Severity, ReportType, ReportStatus }

export type Role =
  | 'SUPERADMIN'
  | 'PROVINCIAL_ADMIN'
  | 'MUNICIPAL_ADMIN'
  | 'AGENCY_ADMIN'
  | 'RESPONDER'
  | 'CITIZEN'

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION'

export type DispatchStatus = 'DISPATCHED' | 'EN_ROUTE' | 'ON_SCENE' | 'RETURNING' | 'STANDBY'

export interface Report {
  id: string
  type: ReportType
  severity: Severity
  status: ReportStatus
  municipality: string
  barangay: string
  description: string
  reporterName: string
  reporterPhone: string
  latitude: number
  longitude: number
  createdAt: string
  updatedAt: string
  resolvedAt?: string
  assignedAgency?: string
  responderCount?: number
  featuredMediaIds?: string[]
  /** From report_ops.triage; absent when no one is reported at risk. */
  lifeSafety?: LifeSafety
}

export interface Responder {
  id: string
  name: string
  agency: string
  status: DispatchStatus
  latitude?: number
  longitude?: number
  lastSeenAt?: string
}

export interface MunicipalPerformance {
  municipality: string
  activeIncidents: number
  activeResponders?: number
  totalResponders?: number
  avgResponseTime?: string
  unresolvedOver24h?: number
  adminOnDuty?: boolean
  adminName?: string
}
