import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore'
import {
  dispatchToReportState,
  type DispatchLifeSafety,
  type DispatchStatus,
  type ReportStatus,
} from '@bantayog/shared-validators'
import { getRedispatchDeadlineMs } from './redispatch-policy.js'

export const ADMIN_ROLES = ['agency_admin', 'municipal_admin', 'provincial_superadmin'] as const

export interface AdminClaims {
  role?: string
  municipalityId?: string
  agencyId?: string
  permittedMunicipalityIds?: string[]
}

/** Keeps only the token fields that decide what an admin may touch. */
export function toAdminClaims(token: Record<string, unknown>): AdminClaims {
  const { role, municipalityId, agencyId, permittedMunicipalityIds } = token
  return {
    ...(typeof role === 'string' && { role }),
    ...(typeof municipalityId === 'string' && { municipalityId }),
    ...(typeof agencyId === 'string' && { agencyId }),
    ...(Array.isArray(permittedMunicipalityIds) && {
      permittedMunicipalityIds: permittedMunicipalityIds.filter(
        (id): id is string => typeof id === 'string',
      ),
    }),
  }
}

/**
 * The province must hear at once when someone it sent does not answer: the town
 * may not know they were sent. `dispatchedByRole` cannot say it, because every
 * reader of it knows only towns and agencies.
 */
export const sentByProvince = (claims: AdminClaims): { sentByProvince?: true } =>
  claims.role === 'provincial_superadmin' ? { sentByProvince: true } : {}

/** The province covers every town; a municipal admin covers their own. */
export function coversTown(claims: AdminClaims, municipalityId: unknown): boolean {
  if (typeof municipalityId !== 'string' || !municipalityId) return false
  if (claims.role === 'provincial_superadmin') return true
  if (claims.role !== 'municipal_admin') return false
  return (
    claims.municipalityId === municipalityId ||
    (claims.permittedMunicipalityIds ?? []).includes(municipalityId)
  )
}

/** One rule for "whose responder is this": the agency's own, or the town's. */
export function managesResponder(
  claims: AdminClaims,
  responder: { agencyId?: unknown; municipalityId?: unknown } | undefined,
): boolean {
  if (!responder) return false
  if (claims.role === 'agency_admin') {
    return Boolean(claims.agencyId) && responder.agencyId === claims.agencyId
  }
  return coversTown(claims, responder.municipalityId)
}

/** Whoever runs the incident controls its teams, even one lent by another town. */
export function managesDispatch(
  claims: AdminClaims,
  dispatch: { municipalityId?: unknown; assignedTo?: Parameters<typeof managesResponder>[1] },
): boolean {
  return (
    managesResponder(claims, dispatch.assignedTo) || coversTown(claims, dispatch.municipalityId)
  )
}

/** People trapped or hurt always get the shortest answer time. */
export function answerDeadlineMs(
  report: Record<string, unknown> | undefined,
  lifeSafety?: DispatchLifeSafety,
): number {
  if (lifeSafety?.trapped || lifeSafety?.injured) return getRedispatchDeadlineMs('high')
  return getRedispatchDeadlineMs(report?.severityDerived ?? report?.severity)
}

// Furthest along first: that team speaks for the incident.
export const ACTIVE_TEAM_STATUSES = [
  'on_scene',
  'en_route',
  'acknowledged',
  'accepted',
  'escalated',
  'pending',
] as const satisfies readonly DispatchStatus[]

export interface ActiveTeam {
  dispatchId: string
  status: DispatchStatus
  assignedTo: { uid: string; agencyId: string; municipalityId: string }
  reportStatus: ReportStatus
  data: DocumentData
}

export function isActiveTeamStatus(status: unknown): boolean {
  return (ACTIVE_TEAM_STATUSES as readonly unknown[]).includes(status)
}

/**
 * Every team still working an incident, furthest along first.
 * Transaction read: call before the transaction's first write.
 */
export async function readActiveTeams(
  tx: Transaction,
  db: Firestore,
  reportId: string,
  exceptDispatchId?: string,
): Promise<ActiveTeam[]> {
  const snap = await tx.get(
    db
      .collection('dispatches')
      .where('reportId', '==', reportId)
      .where('status', 'in', [...ACTIVE_TEAM_STATUSES]),
  )
  return snap.docs
    .filter((d) => d.id !== exceptDispatchId)
    .map((d) => {
      const { status, assignedTo } = d.data() as Pick<ActiveTeam, 'assignedTo'> & {
        status: ActiveStatus
      }
      return {
        ...{ dispatchId: d.id, status, assignedTo },
        reportStatus: dispatchToReportState(status) ?? 'assigned',
        data: d.data(),
      }
    })
    .sort((a, b) => ACTIVE_TEAM_STATUSES.indexOf(a.status) - ACTIVE_TEAM_STATUSES.indexOf(b.status))
}

type ActiveStatus = (typeof ACTIVE_TEAM_STATUSES)[number]

/** What the report says once a team leaves it: the next team, or nobody. */
export function reportAfterTeamLeft(remaining: ActiveTeam[]): {
  status: ReportStatus
  currentDispatchId: string | null
} {
  const next = remaining[0]
  return next
    ? { status: next.reportStatus, currentDispatchId: next.dispatchId }
    : { status: 'verified', currentDispatchId: null }
}
