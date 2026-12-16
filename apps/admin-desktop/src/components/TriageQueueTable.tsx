import {
  Check,
  X,
  Send,
  Archive,
  RotateCcw,
  LifeBuoy,
  HeartPulse,
  Users,
  Accessibility,
  MapPin,
  PhoneOff,
} from 'lucide-react'
import { PEOPLE_POSITION_LABELS, VULNERABLE_GROUP_LABELS } from '@bantayog/shared-validators'
import type { ComponentType, ReactNode } from 'react'
import { SeverityBadge } from './SeverityBadge'
import { ReportTypeIcon } from './ReportTypeIcon'
import { EmptyTriageState } from './EmptyTriageState'
import { formatRelativeTime } from '../utils/format-time'
import type { Report } from '../types'

// Double-encoded (icon + text + color) so it reads on a dim wall display
// and for color-blind operators.
function LifeSafetyFlag({
  label,
  token,
  Icon,
}: {
  label: string
  token: string
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
}) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold tracking-wide"
      style={{
        backgroundColor: `color-mix(in srgb, ${token} 18%, transparent)`,
        color: token,
        border: `1px solid color-mix(in srgb, ${token} 40%, transparent)`,
      }}
    >
      <Icon className="h-3 w-3" aria-hidden={true} />
      {label}
    </span>
  )
}

function LifeSafetyDetail({
  Icon,
  children,
}: {
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
  children: ReactNode
}) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-[var(--color-text-secondary)]">
      <Icon className="h-3 w-3" aria-hidden={true} />
      {children}
    </span>
  )
}

type LifeSafety = NonNullable<Report['lifeSafety']>

function LifeSafetySummary({ report }: { report: Report }) {
  const lifeSafety = report.lifeSafety
  if (!lifeSafety) return null
  return (
    <div className="mb-1 flex flex-wrap items-center gap-1.5">
      <LifeSafetyFlags lifeSafety={lifeSafety} />
      <LifeSafetyDetails lifeSafety={lifeSafety} />
    </div>
  )
}

// Who is at risk, as coloured flags the eye catches first.
function LifeSafetyFlags({ lifeSafety }: { lifeSafety: LifeSafety }) {
  return (
    <>
      {lifeSafety.trapped && (
        <LifeSafetyFlag label="TRAPPED" token="var(--hsu-crit)" Icon={LifeBuoy} />
      )}
      {lifeSafety.injured && (
        <LifeSafetyFlag label="INJURED" token="var(--hsu-warn)" Icon={HeartPulse} />
      )}
      {lifeSafety.peopleNeedingHelp !== undefined && (
        <LifeSafetyFlag
          label={
            lifeSafety.peopleNeedingHelp === 1
              ? '1 PERSON'
              : `${String(lifeSafety.peopleNeedingHelp)} PEOPLE`
          }
          token="var(--hsu-info)"
          Icon={Users}
        />
      )}
    </>
  )
}

// What responders need to know about them, in plain text after the flags.
function LifeSafetyDetails({ lifeSafety }: { lifeSafety: LifeSafety }) {
  return (
    <>
      {lifeSafety.vulnerableGroups && lifeSafety.vulnerableGroups.length > 0 && (
        <LifeSafetyDetail Icon={Accessibility}>
          {lifeSafety.vulnerableGroups.map((group) => VULNERABLE_GROUP_LABELS[group]).join(' · ')}
        </LifeSafetyDetail>
      )}
      {lifeSafety.peoplePosition && (
        <LifeSafetyDetail Icon={MapPin}>
          {PEOPLE_POSITION_LABELS[lifeSafety.peoplePosition]}
        </LifeSafetyDetail>
      )}
      {lifeSafety.reporterOnScene === false && (
        <LifeSafetyDetail Icon={PhoneOff}>Reporter not on scene: confirm location</LifeSafetyDetail>
      )}
      {lifeSafety.urgencyReason && (
        <span className="truncate text-xs italic text-[var(--color-text-secondary)]">
          {lifeSafety.urgencyReason}
        </span>
      )}
    </>
  )
}

interface Props {
  reports: Report[]
  selectedIds: Set<string>
  loadingIds?: Set<string>
  bulkLoading?: boolean
  bulkVerifyIds?: Set<string>
  bulkRejectIds?: Set<string>
  onToggleSelect: (id: string) => void
  onSelectAll: () => void
  onVerify: (id: string) => void
  onReject: (id: string) => void
  onDispatch: (id: string) => void
  onRowClick: (report: Report) => void
  onBulkVerify?: (ids: Set<string>) => void | Promise<void>
  onBulkReject?: (ids: Set<string>) => void | Promise<void>
  onClose?: (id: string) => void
  onReopen?: (id: string) => void
}

function actionFlags(status: string) {
  const canVerify = status === 'new' || status === 'awaiting_verify'
  const canReject = status === 'awaiting_verify'
  // Dispatch is owned by the Map/Dispatch surfaces; verified triage rows route
  // there instead of dispatching directly from this table.
  const canDispatch = false
  const canClose = status === 'resolved'
  const canReopen = status === 'closed'
  return { canVerify, canReject, canDispatch, canClose, canReopen }
}

function RowActionButton({
  onClick,
  loading,
  icon: Icon,
  label,
  ariaLabel = label,
  colorClass,
}: {
  onClick: () => void
  loading: boolean
  icon: ComponentType<{ className?: string }>
  label: string
  ariaLabel?: string
  colorClass: string
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      disabled={loading}
      className={`flex items-center gap-1 rounded px-2 py-1.5 text-xs font-medium ${colorClass} hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50`}
      aria-label={ariaLabel}
    >
      {loading ? (
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : (
        <Icon className="h-4 w-4" />
      )}
      <span>{label}</span>
    </button>
  )
}

function ReportRowActions({
  reportId,
  actions,
  loading,
  onVerify,
  onReject,
  onDispatch,
  onClose,
  onReopen,
}: {
  reportId: string
  actions: ReturnType<typeof actionFlags>
  loading: boolean
  onVerify: (id: string) => void
  onReject: (id: string) => void
  onDispatch: (id: string) => void
  onClose: ((id: string) => void) | undefined
  onReopen: ((id: string) => void) | undefined
}) {
  return (
    <div className="flex gap-1">
      {actions.canVerify && (
        <RowActionButton
          onClick={() => {
            onVerify(reportId)
          }}
          loading={loading}
          icon={Check}
          label="Verify"
          colorClass="text-[var(--color-success)]"
        />
      )}
      {actions.canReject && (
        <RowActionButton
          onClick={() => {
            onReject(reportId)
          }}
          loading={loading}
          icon={X}
          label="Reject"
          colorClass="text-[var(--color-danger)]"
        />
      )}
      {actions.canDispatch && (
        <RowActionButton
          onClick={() => {
            onDispatch(reportId)
          }}
          loading={loading}
          icon={Send}
          label="Dispatch"
          colorClass="text-[var(--color-info)]"
        />
      )}
      {actions.canClose && onClose && (
        <RowActionButton
          onClick={() => {
            onClose(reportId)
          }}
          loading={loading}
          icon={Archive}
          label="Close"
          ariaLabel="Close report"
          colorClass="text-[var(--color-text-secondary)]"
        />
      )}
      {actions.canReopen && onReopen && (
        <RowActionButton
          onClick={() => {
            onReopen(reportId)
          }}
          loading={loading}
          icon={RotateCcw}
          label="Reopen"
          ariaLabel="Reopen report"
          colorClass="text-[var(--color-warning)]"
        />
      )}
    </div>
  )
}

export function TriageQueueTable({
  reports,
  selectedIds,
  loadingIds = new Set(),
  bulkLoading = false,
  bulkVerifyIds = new Set(),
  bulkRejectIds = new Set(),
  onToggleSelect,
  onSelectAll,
  onVerify,
  onReject,
  onDispatch,
  onRowClick,
  onBulkVerify,
  onBulkReject,
  onClose,
  onReopen,
}: Props) {
  const allSelected = reports.length > 0 && reports.every((r) => selectedIds.has(r.id))

  if (reports.length === 0) {
    return <EmptyTriageState />
  }

  const hasVerifyTargets = bulkVerifyIds.size > 0
  const hasRejectTargets = bulkRejectIds.size > 0

  return (
    <div>
      {selectedIds.size > 0 && (
        <div
          data-testid="bulk-action-bar"
          className="sticky top-0 z-20 mb-2 flex items-center gap-2 border-b border-white/10 bg-[var(--color-surface-elevated)] px-4 py-2"
        >
          <span className="text-sm text-[var(--color-text-secondary)]">
            {selectedIds.size} selected
          </span>
          <button
            type="button"
            className="rounded bg-[var(--color-success)] px-3 py-1 text-xs text-white hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
            onClick={() => {
              void onBulkVerify?.(selectedIds)
            }}
            disabled={!hasVerifyTargets || bulkLoading}
          >
            {bulkLoading ? (
              <div className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              'Verify Selected'
            )}
          </button>
          <button
            type="button"
            className="rounded bg-[var(--color-danger)] px-3 py-1 text-xs text-white hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
            onClick={() => {
              void onBulkReject?.(selectedIds)
            }}
            disabled={!hasRejectTargets || bulkLoading}
          >
            {bulkLoading ? (
              <div className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              'Reject Selected'
            )}
          </button>
        </div>
      )}
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 z-10 border-b border-white/10 bg-[var(--color-surface-elevated)] text-xs uppercase text-[var(--color-text-muted)]">
          <tr>
            <th className="px-4 py-2">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={onSelectAll}
                aria-label="Select all"
              />
            </th>
            <th className="px-4 py-2">Time</th>
            <th className="px-4 py-2">Summary</th>
            <th className="px-4 py-2">Type</th>
            <th className="px-4 py-2">Severity</th>
            <th className="px-4 py-2">Municipality</th>
            <th className="px-4 py-2">Barangay</th>
            <th className="px-4 py-2">Actions</th>
          </tr>
        </thead>
        <tbody>
          {reports.map((report) => {
            const actions = actionFlags(report.status)
            return (
              <tr
                key={report.id}
                data-testid={`report-row-${report.id}`}
                className="cursor-pointer border-b border-white/5 hover:bg-white/5"
                onClick={() => {
                  onRowClick(report)
                }}
              >
                <td
                  className="px-4 py-3"
                  onClick={(e) => {
                    e.stopPropagation()
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.has(report.id)}
                    onChange={() => {
                      onToggleSelect(report.id)
                    }}
                    aria-label={`Select report ${report.id}`}
                  />
                </td>
                <td className="px-4 py-3 font-mono text-xs text-[var(--color-text-secondary)]">
                  {formatRelativeTime(report.createdAt)}
                </td>
                <td className="max-w-[24rem] px-4 py-3 text-[var(--color-text-primary)]">
                  <LifeSafetySummary report={report} />
                  <p className="truncate">
                    {typeof report.description === 'string' && report.description.trim()
                      ? report.description.trim()
                      : 'Report details pending'}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <ReportTypeIcon type={report.type} />
                </td>
                <td className="px-4 py-3">
                  <SeverityBadge severity={report.severity} />
                </td>
                <td className="px-4 py-3 text-[var(--color-text-primary)]">
                  {report.municipality}
                </td>
                <td className="px-4 py-3 text-[var(--color-text-secondary)]">{report.barangay}</td>
                <td className="px-4 py-3">
                  <ReportRowActions
                    reportId={report.id}
                    actions={actions}
                    loading={loadingIds.has(report.id)}
                    onVerify={onVerify}
                    onReject={onReject}
                    onDispatch={onDispatch}
                    onClose={onClose}
                    onReopen={onReopen}
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
