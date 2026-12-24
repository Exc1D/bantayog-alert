import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ProvincialMap } from '../components/ProvincialMap'
import { TriagePanel, type ResponderEntry } from '../components/TriagePanel'
import { OfflineBanner } from '../components/OfflineBanner'
import { MapOverlayControls } from '../components/MapOverlayControls'
import { MunicipalDrillDown } from '../components/MunicipalDrillDown'
import { DeclareAlertModal } from '../components/DeclareAlertModal'
import { PageSkeleton } from '../components/PageSkeleton'
import { SuccessBanner } from '../components/SuccessBanner'
import { ActionErrorBanner } from '../components/ActionErrorBanner'
import { SkipLink } from '../components/SkipLink'
import { MapKeyboardNav } from '../components/MapKeyboardNav'
import { HelpModal } from '../components/HelpModal'
import { ConfirmationModal } from '../components/ConfirmationModal'
import { useCommandCenterStore } from '../stores/commandCenterStore'
import { useFirestoreListeners } from '../hooks/useFirestoreListeners'
import { useReporterContact } from '../hooks/useReporterContact'
import { useWindowSyncContext } from '../providers/WindowSyncProvider'
import { useUrlSync } from '../hooks/useUrlSync'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { callables } from '../services/callables'
import { db } from '../app/firebase'
import { ACTIVE_REPORT_STATUSES } from '@bantayog/shared-types'
import { mapReportDocToReport } from '../utils/map-report-doc'
import { withRetry } from '../utils/withRetry'
import {
  REJECTION_REASONS,
  type RejectionReason,
  isValidRejectionReason,
} from '../constants/report'
import type { Report, MunicipalPerformance } from '../types'

const REJECT_NOTE_MAX_LENGTH = 500

// Only responders marked available: dispatchResponder refuses everyone else.
function availableResponders(responders: [string, unknown][]): ResponderEntry[] {
  return responders
    .filter(
      ([, data]) =>
        (data as Record<string, unknown> | undefined)?.availabilityStatus === 'available',
    )
    .map(([uid, data]) => {
      const d = data as Record<string, unknown> | undefined
      const entry: ResponderEntry = {
        uid,
        canReceiveAlerts: Array.isArray(d?.fcmTokens) && d.fcmTokens.length > 0,
      }
      if (typeof d?.displayName === 'string') entry.displayName = d.displayName
      if (typeof d?.agencyId === 'string') entry.agencyId = d.agencyId
      return entry
    })
    .filter((r) => r.uid)
}

function actionErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message
  return fallback
}

// The command-center page wires ~30 hooks into one layout; splitting it is its
// own refactor, not something to fold into a feature change.
// fallow-ignore-next-line complexity
export default function MapPage() {
  const {
    selectedReportId,
    selectedMunicipalityId,
    selectReport,
    selectMunicipality,
    activeOverlays,
    toggleOverlay,
  } = useCommandCenterStore()

  useUrlSync({
    reportId: selectedReportId,
    municipalityId: selectedMunicipalityId,
    overlays: Array.from(activeOverlays),
    onReportIdChange: selectReport,
    onMunicipalityIdChange: selectMunicipality,
    onOverlaysChange: (overlays) => {
      const current = new Set(activeOverlays)
      const next = new Set(overlays)
      // Toggle overlays that differ
      for (const o of current) {
        if (!next.has(o)) toggleOverlay(o)
      }
      for (const o of next) {
        if (!current.has(o)) toggleOverlay(o)
      }
    },
  })

  const {
    loading,
    error,
    reports: reportDocs,
    responders,
  } = useFirestoreListeners({
    windowType: 'map',
    db,
  })

  const { sendSync, subscribe } = useWindowSyncContext()

  const reports = (reportDocs as ((typeof reportDocs)[number] & Record<string, unknown>)[])
    .map(mapReportDocToReport)
    .filter((r): r is Report => r !== null)

  // Apply the All / Active Only overlay filter. Keep the full `reports` list
  // for selectedReport lookup and dispatch handlers so those never lose context.
  const visibleReports = activeOverlays.has('active_only')
    ? reports.filter((r) => ACTIVE_REPORT_STATUSES.includes(r.status))
    : reports

  const selectedReport = reports.find((r) => r.id === selectedReportId) ?? null
  const reporterPhone = useReporterContact(selectedReport?.id)
  const [actionError, setActionError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [alertModalOpen, setAlertModalOpen] = useState(false)
  const [alertPrefill, setAlertPrefill] = useState<
    { municipalityId: string | undefined; reportId: string | undefined } | undefined
  >(undefined)
  const [helpModalOpen, setHelpModalOpen] = useState(false)
  const [verifyConfirmOpen, setVerifyConfirmOpen] = useState(false)
  const [verifyPendingId, setVerifyPendingId] = useState<string | null>(null)
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false)
  const [rejectPendingId, setRejectPendingId] = useState<string | null>(null)
  const [rejectReason, setRejectReason] = useState<RejectionReason>('insufficient_detail')
  const [rejectNote, setRejectNote] = useState('')

  const navigate = useNavigate()

  const municipalityData: MunicipalPerformance | null = useMemo(() => {
    if (!selectedMunicipalityId) return null
    const muniReports = reports.filter((r) => r.municipality === selectedMunicipalityId)
    return {
      municipality: selectedMunicipalityId,
      activeIncidents: muniReports.filter((r) => ACTIVE_REPORT_STATUSES.includes(r.status)).length,
    }
  }, [selectedMunicipalityId, reports])

  // Cross-window sync: receive from dashboard
  useEffect(() => {
    return subscribe((msg) => {
      if (msg.type === 'select:report' && msg.source === 'dashboard') {
        selectReport(msg.reportId)
      }
      if (msg.type === 'select:municipality' && msg.source === 'dashboard') {
        selectMunicipality(msg.municipalityId)
      }
    })
  }, [subscribe, selectReport, selectMunicipality])

  const handlePinClick = useCallback(
    (reportId: string) => {
      selectReport(reportId)
      sendSync({ type: 'select:report', reportId, source: 'map' })
    },
    [selectReport, sendSync],
  )

  const clearActionError = useCallback(() => {
    setActionError(null)
  }, [])

  const handleVerify = useCallback(async (id: string) => {
    try {
      // Key generated before withRetry so every attempt replays the same key.
      const idempotencyKey = crypto.randomUUID()
      await withRetry(() => callables.verifyReport({ reportId: id, idempotencyKey }))
      setSuccessMessage('Report verified')
    } catch (err) {
      setActionError(actionErrorMessage(err, 'Verify failed'))
    } finally {
      setVerifyPendingId(null)
      setVerifyConfirmOpen(false)
    }
  }, [])

  const handleRequestVerify = useCallback((id: string) => {
    setActionError(null)
    setSuccessMessage(null)
    setVerifyPendingId(id)
    setVerifyConfirmOpen(true)
  }, [])

  const handleCancelVerify = useCallback(() => {
    setVerifyPendingId(null)
    setVerifyConfirmOpen(false)
  }, [])

  const handleReject = useCallback(async (id: string, reason: RejectionReason, note: string) => {
    try {
      const trimmedNote = note.trim()
      if (trimmedNote.length > REJECT_NOTE_MAX_LENGTH) {
        setActionError('Admin note must be 500 characters or fewer')
        return
      }
      const idempotencyKey = crypto.randomUUID()
      await withRetry(() =>
        callables.rejectReport({
          reportId: id,
          reason,
          ...(trimmedNote ? { notes: trimmedNote } : {}),
          idempotencyKey,
        }),
      )
      setSuccessMessage('Report rejected')
    } catch (err) {
      setActionError(actionErrorMessage(err, 'Reject failed'))
    } finally {
      setRejectConfirmOpen(false)
      setRejectPendingId(null)
    }
  }, [])

  const handleRequestReject = useCallback((id: string) => {
    setActionError(null)
    setSuccessMessage(null)
    setRejectPendingId(id)
    setRejectReason('insufficient_detail')
    setRejectNote('')
    setRejectConfirmOpen(true)
  }, [])

  const handleCancelReject = useCallback(() => {
    setRejectPendingId(null)
    setRejectConfirmOpen(false)
  }, [])

  const handleDispatch = useCallback(
    async (reportId: string, _agency: string, responderUid: string) => {
      await Promise.resolve()
      setActionError(null)
      const report = reports.find((r) => r.id === reportId)
      if (report?.status !== 'verified') {
        setActionError('Dispatch requires a verified report')
        return
      }
      try {
        const idempotencyKey = crypto.randomUUID()
        await withRetry(() =>
          callables.dispatchResponder({
            reportId,
            responderUid,
            idempotencyKey,
          }),
        )
        setSuccessMessage('Responder dispatched')
      } catch (err) {
        setActionError(actionErrorMessage(err, 'Dispatch failed'))
      }
    },
    [reports],
  )

  const clearSuccessMessage = useCallback(() => {
    setSuccessMessage(null)
  }, [setSuccessMessage])

  useKeyboardShortcuts([
    {
      key: 'd',
      handler: () => {
        void navigate('/dispatches')
      },
    },
    {
      key: 'f',
      handler: () => {
        void navigate('/feed')
      },
    },
    {
      key: '?',
      handler: () => {
        setHelpModalOpen(true)
      },
    },
    {
      key: 'Escape',
      handler: () => {
        setHelpModalOpen(false)
      },
    },
    {
      key: 'ArrowUp',
      handler: () => {
        if (!selectedReportId || visibleReports.length === 0) return
        const idx = visibleReports.findIndex((r) => r.id === selectedReportId)
        const nextIdx = idx <= 0 ? visibleReports.length - 1 : idx - 1
        const nextReport = visibleReports[nextIdx]
        if (nextReport) handlePinClick(nextReport.id)
      },
    },
    {
      key: 'ArrowDown',
      handler: () => {
        if (!selectedReportId || visibleReports.length === 0) return
        const idx = visibleReports.findIndex((r) => r.id === selectedReportId)
        const nextIdx = idx >= visibleReports.length - 1 ? 0 : idx + 1
        const nextReport = visibleReports[nextIdx]
        if (nextReport) handlePinClick(nextReport.id)
      },
    },
  ])

  if (loading) {
    return (
      <>
        {error && (
          <OfflineBanner
            error={error}
            onRetry={() => {
              window.location.reload()
            }}
          />
        )}
        <PageSkeleton variant="map" />
      </>
    )
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-[var(--color-surface)]">
      <SkipLink />
      <OfflineBanner
        error={error}
        onRetry={() => {
          window.location.reload()
        }}
      />
      {successMessage && (
        <div className="absolute left-0 right-0 top-12 z-[1002] px-4">
          <SuccessBanner message={successMessage} onDismiss={clearSuccessMessage} />
        </div>
      )}
      {actionError && (
        <div className="absolute left-0 right-0 top-12 z-[1002] px-4">
          <ActionErrorBanner message={actionError} onDismiss={clearActionError} />
        </div>
      )}
      <div id="main-content" className="relative flex-1">
        <MapKeyboardNav
          reports={visibleReports}
          selectedReportId={selectedReportId}
          onSelect={handlePinClick}
        />
        <div className="isolate h-full w-full">
          <ProvincialMap
            reports={visibleReports}
            selectedReportId={selectedReportId}
            onPinClick={handlePinClick}
          />
        </div>
        {visibleReports.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-lg border border-white/10 bg-[var(--color-surface-elevated)] px-6 py-4 text-center shadow-xl">
              <p className="text-sm font-medium text-[var(--color-text-primary)]">
                No active incidents
              </p>
              <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                Reports will appear here as they are submitted.
              </p>
            </div>
          </div>
        )}
        <MapOverlayControls
          activeOverlays={activeOverlays}
          onToggleOverlay={toggleOverlay}
          triagePanelOpen={!!selectedReport}
        />
        <TriagePanel
          report={selectedReport}
          reporterPhone={reporterPhone}
          responders={availableResponders(responders)}
          onClose={() => {
            selectReport(null)
          }}
          onVerify={handleRequestVerify}
          onReject={handleRequestReject}
          onDispatch={(reportId, agency, responderUid) =>
            void handleDispatch(reportId, agency, responderUid)
          }
          onDeclareAlert={(reportId) => {
            setAlertPrefill({
              reportId,
              municipalityId: selectedReport?.municipality ?? undefined,
            })
            setAlertModalOpen(true)
          }}
        />
        {municipalityData && (
          <div className="absolute bottom-4 left-4 z-20 max-w-xs">
            <MunicipalDrillDown
              data={municipalityData}
              onClose={() => {
                selectMunicipality(null)
              }}
            />
          </div>
        )}
        <DeclareAlertModal
          open={alertModalOpen}
          prefill={alertPrefill}
          onClose={() => {
            setAlertModalOpen(false)
            setAlertPrefill(undefined)
          }}
          onSuccess={() => {
            setAlertModalOpen(false)
            setAlertPrefill(undefined)
            setSuccessMessage('Alert declared successfully')
          }}
          onError={(msg) => {
            setActionError(msg)
          }}
        />
        <HelpModal
          open={helpModalOpen}
          onClose={() => {
            setHelpModalOpen(false)
          }}
          shortcuts={[
            { key: '↑', description: 'Previous incident' },
            { key: '↓', description: 'Next incident' },
            { key: 'Tab', description: 'Focus the incident list' },
            { key: '?', description: 'Show keyboard shortcuts' },
            { key: 'Esc', description: 'Close help' },
          ]}
        />
        <ConfirmationModal
          open={verifyConfirmOpen}
          title="Verify Report"
          message="This will advance the report to verified status. It cannot be undone."
          confirmLabel="Verify"
          confirmVariant="primary"
          onConfirm={() => {
            if (verifyPendingId) {
              void handleVerify(verifyPendingId)
            }
          }}
          onCancel={handleCancelVerify}
        />
        <ConfirmationModal
          open={rejectConfirmOpen}
          title="Reject Report"
          message="This permanently rejects a citizen's emergency report and cannot be undone."
          confirmLabel="Reject"
          confirmVariant="danger"
          onConfirm={() => {
            if (rejectPendingId) {
              void handleReject(rejectPendingId, rejectReason, rejectNote)
            }
          }}
          onCancel={handleCancelReject}
        >
          <div className="mt-4 space-y-3">
            <label
              htmlFor="map-reject-reason"
              className="block text-sm font-medium text-[var(--color-text-primary)]"
            >
              Rejection reason
            </label>
            <select
              id="map-reject-reason"
              aria-label="Rejection reason"
              value={rejectReason}
              onChange={(e) => {
                const value = e.target.value
                if (isValidRejectionReason(value)) {
                  setRejectReason(value)
                }
              }}
              className="w-full rounded-md border border-white/10 bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-white/30"
            >
              {REJECTION_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <textarea
              aria-label="Admin note (optional)"
              placeholder="Optional note (max 500 characters)"
              maxLength={REJECT_NOTE_MAX_LENGTH}
              value={rejectNote}
              onChange={(e) => {
                setRejectNote(e.target.value)
              }}
              rows={3}
              className="w-full resize-none rounded-md border border-white/10 bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:ring-2 focus:ring-white/30"
            />
          </div>
        </ConfirmationModal>
      </div>
    </div>
  )
}
