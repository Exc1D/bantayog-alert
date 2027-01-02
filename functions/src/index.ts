// Cloud Functions v2 entry point.
export { setStaffClaims, suspendStaffAccount } from './domains/users/account-lifecycle.js'
export { registerCitizen } from './domains/users/callables.js'
export {
  withIdempotency,
  IdempotencyMismatchError,
  IdempotencyInProgressError,
} from './idempotency/guard.js'
export { requestUploadUrl } from './domains/media/callables.js'
export { verifyReport } from './domains/reports/verify-report.js'
export { unpublishReport } from './domains/reports/unpublish-report.js'
export { requestLookup } from './domains/reports/request-lookup.js'
export { submitCitizenReport } from './domains/reports/submit-citizen-report.js'
export { submitReportFeedback } from './domains/reports/submit-report-feedback.js'
export { cancelReportByCitizen } from './domains/reports/cancel-report-by-citizen.js'
export { dispatchResponder } from './domains/dispatches/dispatch-responder.js'
export { cancelDispatch } from './domains/dispatches/cancel-dispatch.js'
export { rejectReport } from './domains/reports/reject-report.js'
export { acceptDispatch } from './domains/dispatches/accept-dispatch.js'
export { advanceDispatch } from './domains/dispatches/advance-dispatch.js'
export { declineDispatch } from './domains/dispatches/decline-dispatch.js'
export { escalateDispatch } from './domains/dispatches/escalate-dispatch.js'
export {
  requestAgencyHelp,
  declineAgencyHelp,
  withdrawAgencyHelp,
} from './domains/dispatches/agency-help.js'
export { markHandled } from './domains/dispatches/mark-handled.js'
export { getOpsMetrics } from './domains/ops/callables.js'
export { setCitizenContentVisibility } from './domains/ops/citizen-content-visibility.js'
export { updateMunicipalityContact } from './domains/ops/update-municipality-contact.js'
export { changeTownHelp } from './domains/ops/change-town-help.js'
export { closeReport } from './domains/reports/close-report.js'
export { submitResponderWitnessedReport } from './domains/reports/submit-responder-witnessed-report.js'
export { triggerSOS } from './domains/agency/trigger-sos.js'
export { answerSos } from './domains/agency/answer-sos.js'
export { requestBackup } from './domains/agency/request-backup.js'
export { teamSays } from './domains/dispatches/team-says.js'
export { writeToCitizen, writeToOffice } from './domains/reports/citizen-talk.js'
export { writeToWaiting } from './domains/reports/write-to-waiting.js'
export { askNearby } from './domains/asks/ask-nearby.js'
export { answerAsk } from './domains/asks/answer-ask.js'
export { ringAgain, rollCall, settleRollCall } from './domains/asks/roll-call.js'
export { answerRollCall } from './domains/asks/answer-roll-call.js'
export { setCamera } from './domains/camera/set-camera.js'
export { showCamera } from './domains/camera/show-camera.js'
export { watchCamera } from './domains/camera/watch-camera.js'
export { teamPhoto } from './domains/asks/team-photo.js'
export { markDispatchUnableToComplete } from './domains/dispatches/mark-dispatch-unable-to-complete.js'
export {
  reinstateResponder,
  suspendResponder,
  revokeResponder,
  bulkAvailabilityOverride,
} from './domains/users/responder-roster.js'
export { duplicateClusterTrigger } from './domains/reports/duplicate-cluster-trigger.js'
export { mergeDuplicates } from './domains/reports/merge-duplicates.js'
export { separateReport } from './domains/reports/separate-report.js'
export { setIncidentPlace } from './domains/reports/set-incident-place.js'
export { logCall } from './domains/reports/log-call.js'
export { correctIncident } from './domains/reports/correct-incident.js'
export { answerTown, askProvince } from './domains/reports/province-help.js'
export { theySaid } from './domains/reports/they-said.js'
export { setCallerNumber } from './domains/reports/set-caller-number.js'
export { updateTeam } from './domains/dispatches/update-team.js'
export { incidentHistory } from './domains/reports/incident-history.js'
export { officeSeen } from './domains/ops/office-seen.js'
export { shiftNote } from './domains/ops/shift-notes.js'

export { phonesReady } from './domains/alerts/phones-ready.js'
export { subscribeToAlerts } from './domains/alerts/subscribe-to-alerts.js'
export { unsubscribeFromAlerts } from './domains/alerts/unsubscribe-to-alerts.js'

// onMediaFinalize is lazily instantiated to avoid triggering Firebase Functions v2
// storage import-time env checks (FIREBASE_CONFIG) during unit testing.
import { onObjectFinalized } from 'firebase-functions/v2/storage'
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore'
import { getStorage } from 'firebase-admin/storage'
import { getFirestore } from 'firebase-admin/firestore'
import { onMediaFinalizeCore, type FileHandle } from './domains/media/core.js'
import { attachPendingMediaCore } from './domains/media/attach.js'
import { processInboxItemCore } from './domains/reports/process-inbox-item.js'
import { BantayogError, logDimension } from '@bantayog/shared-validators'

const log = logDimension('index')

export const processInboxItem = onDocumentCreated(
  {
    document: 'report_inbox/{inboxId}',
    region: 'asia-southeast1',
    maxInstances: 100,
    timeoutSeconds: 30,
    memory: '512MiB',
  },
  async (event) => {
    try {
      await processInboxItemCore({ db: getFirestore(), inboxId: event.params.inboxId })
    } catch (err: unknown) {
      if (err instanceof BantayogError) {
        log({
          severity: 'ERROR',
          code: err.code,
          message: `processInboxItem failed for inbox ${event.params.inboxId}: ${err.message}`,
        })
        return // terminal error — do not retry
      }
      throw err // unexpected error — retry
    }
  },
)

export const onMediaFinalize = onObjectFinalized(
  {
    region: 'asia-southeast1',
    maxInstances: 50,
    timeoutSeconds: 60,
    memory: '1GiB',
  },
  async (event) => {
    const bucket = getStorage().bucket(event.data.bucket)
    const db = getFirestore()
    try {
      await onMediaFinalizeCore({
        bucket: bucket as unknown as { file(name: string): FileHandle },
        bucketName: event.data.bucket,
        objectName: event.data.name,
        now: () => Date.now(),
        writePending: async (payload) => {
          // merge: the report may already have written its half.
          await db.collection('pending_media').doc(payload.uploadId).set(payload, { merge: true })
        },
      })
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: string }).code
          : undefined
      if (code === 'MEDIA_REJECTED_MIME' || code === 'MEDIA_REJECTED_CORRUPT') {
        return
      }
      const message = err instanceof Error ? err.message : String(err)
      log({
        severity: 'ERROR',
        code: 'MEDIA_FINALIZE_FAILED',
        message: `onMediaFinalize failed: ${message}`,
      })
      throw err
    }
  },
)

// Completes a photo attach once both the photo and its report have written
// their half of pending_media/{uploadId}; see domains/media/attach.ts.
export const attachPendingMedia = onDocumentWritten(
  {
    document: 'pending_media/{uploadId}',
    region: 'asia-southeast1',
    maxInstances: 50,
    timeoutSeconds: 60,
  },
  async (event) => {
    if (!event.data?.after.exists) return
    await attachPendingMediaCore({
      db: getFirestore(),
      bucketFor: (name) => getStorage().bucket(name),
      uploadId: event.params.uploadId,
    })
  },
)

export { dispatchMirrorToReport } from './domains/reports/dispatch-mirror-to-report.js'
// auditExportBatch and auditExportHealthCheck are not deployed: they fail on every
// run until the BigQuery audit tables exist and match their columns. To turn them
// on, call them from a group in scheduled.ts; exporting them adds paid schedules.
export { everyMinuteJobs, everyFiveMinutesJobs, dailyJobs } from './scheduled.js'
export { situationFlagCounter } from './domains/ops/situation-flag-counter.js'
export { createSituationUpdate } from './domains/ops/create-situation-update.js'
export { judgePost, postAsOffice, stopPosting } from './domains/ops/community.js'
export { declareAlert, endAlert } from './domains/alerts/callables.js'
export { changeAlert } from './domains/alerts/change-alert.js'
export { setRetentionExempt } from './domains/erasure/set-retention-exempt.js'
export { approveErasureRequest } from './domains/erasure/approve-erasure-request.js'
export { requestDataErasure } from './domains/erasure/request-data-erasure.js'
export { requestDataExport } from './domains/erasure/request-data-export.js'
export { setErasureLegalHold } from './domains/erasure/set-erasure-legal-hold.js'
export { createUser } from './domains/users/create-user.js'
export { createResponder } from './domains/users/create-responder.js'
export { redispatchReport } from './domains/dispatches/redispatch-report.js'
export { reopenReport } from './domains/reports/reopen-report.js'
export {
  suspendUser,
  reinstateUser,
  revokeUser,
  resetUserTotp,
} from './domains/users/user-management.js'
export { deleteOwnAnonymousAccount } from './domains/users/delete-own-anonymous-account.js'
export { updateAccount } from './domains/users/update-account.js'
export { saveAgency } from './domains/users/save-agency.js'
