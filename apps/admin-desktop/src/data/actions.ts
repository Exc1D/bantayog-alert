import { callables, type CancelDispatchReason } from '../services/callables'
import type { Incident, Team } from '../lib/incidents'

/**
 * Everything an admin can do to an incident. Each call makes its key once and
 * reuses it when the connection drops, so a retry can never do the same thing
 * twice.
 */

const RETRY_WAITS_MS = [600, 1_800]

function lostConnection(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code
  return code === 'functions/unavailable' || code === 'functions/deadline-exceeded'
}

async function once<T>(call: (key: { idempotencyKey: string }) => Promise<T>): Promise<T> {
  const key = { idempotencyKey: crypto.randomUUID() }
  for (const wait of RETRY_WAITS_MS) {
    try {
      return await call(key)
    } catch (err) {
      if (!lostConnection(err)) throw err
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
  return call(key)
}

const isChecked = (incident: Pick<Incident, 'status'>) =>
  incident.status !== 'new' && incident.status !== 'awaiting_verify'

/** Marks a report as real. `publicText` also puts it on the citizens' map. */
export async function confirmReal(
  incident: Pick<Incident, 'id' | 'status'>,
  publicText?: string,
): Promise<void> {
  if (isChecked(incident)) return
  const check = () =>
    once((key) =>
      callables.verifyReport({
        reportId: incident.id,
        ...(publicText && { scrubbedDescription: publicText }),
        ...key,
      }),
    )
  const { status } = await check()
  // Functions from before the one-step check need a second call.
  if (status === 'awaiting_verify') await check()
}

export interface SendResult {
  sent: { uid: string; dispatchId: string }[]
  failed: { uid: string; error: unknown }[]
}

/** Sends each person on their own, so one refusal does not stop the others. */
export async function sendTeams(
  incidentId: string,
  uids: string[],
  requestId?: string,
): Promise<SendResult> {
  const result: SendResult = { sent: [], failed: [] }
  for (const uid of uids) {
    try {
      const { dispatchId } = await once((key) =>
        callables.dispatchResponder({
          reportId: incidentId,
          responderUid: uid,
          ...(requestId && { requestId }),
          ...key,
        }),
      )
      result.sent.push({ uid, dispatchId })
    } catch (error) {
      result.failed.push({ uid, error })
    }
  }
  return result
}

export const callBack = (dispatchId: string, reason: CancelDispatchReason = 'admin_error') =>
  once((key) => callables.cancelDispatch({ dispatchId, reason, ...key }))

export const replaceTeam = (team: Pick<Team, 'dispatchId'>, newResponderUid: string) =>
  once((key) =>
    callables.escalateDispatch({ dispatchId: team.dispatchId, newResponderUid, ...key }),
  )

export const askAgency = (incidentId: string, agencyId: string, message: string) =>
  once((key) =>
    callables.requestAgencyHelp({
      reportId: incidentId,
      agencyId,
      ...(message.trim() && { message: message.trim() }),
      ...key,
    }),
  )

export const declineRequest = (requestId: string, reason: string) =>
  once((key) => callables.declineAgencyHelp({ requestId, reason, ...key }))

export type NotRealReason = 'obviously_false' | 'test_submission' | 'insufficient_detail'

export const markNotReal = (reportId: string, reason: NotRealReason) =>
  once((key) => callables.rejectReport({ reportId, reason, ...key }))

export async function joinReports(keep: string, duplicates: string[]): Promise<void> {
  const result = await once((key) =>
    callables.mergeDuplicates({ primaryReportId: keep, duplicateReportIds: duplicates, ...key }),
  )
  if (!result.success) throw new Error(result.errorCode)
}

export const closeIncident = (reportId: string, summary: string) =>
  once((key) =>
    callables.closeReport({
      reportId,
      ...(summary.trim() && { closureSummary: summary.trim() }),
      ...key,
    }),
  )

export const reopenIncident = (reportId: string, reason: string) =>
  once((key) => callables.reopenReport({ reportId, reason, ...key }))

export const takeOffMap = (reportId: string) =>
  once((key) => callables.unpublishReport({ reportId, reason: 'sensitive_content', ...key }))

export const showToCitizens = (surface: 'feed' | 'alerts', contentId: string, visible: boolean) =>
  once((key) =>
    callables.setCitizenContentVisibility({
      surface,
      contentId,
      visibility: visible ? 'public' : 'internal',
      reason: surface === 'alerts' ? 'other' : 'sensitive_content',
      ...key,
    }),
  )

export const setDuty = (uid: string, onDuty: boolean) =>
  once((key) =>
    callables.bulkAvailabilityOverride({
      uids: [uid],
      status: onDuty ? 'available' : 'off_duty',
      ...key,
    }),
  )

export const pauseAccount = (uid: string) =>
  once((key) => callables.suspendResponder({ uid, ...key }))

export const resumeAccount = (uid: string) =>
  once((key) => callables.reinstateResponder({ uid, ...key }))

export const removeAccount = (uid: string) =>
  once((key) => callables.revokeResponder({ uid, ...key }))

export const addResponder = (person: {
  displayName: string
  phone: string
  agencyId: string
  municipalityId: string
}) => once((key) => callables.createResponder({ ...person, ...key }))
