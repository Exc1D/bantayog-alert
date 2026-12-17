import { useNavigate } from 'react-router-dom'
import { ChevronRight, Bell, X, Siren } from 'lucide-react'
import { ACTIVE_REPORT_STATUSES } from '@bantayog/shared-types'
import { useMyActiveReports } from '../hooks/useMyActiveReports.js'
import {
  getHazardTypePresentation,
  getOperationalStagePresentation,
} from '../utils/status-registry.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { buildTrackingTimeline } from '../utils/tracking-timeline.js'
import { useState, useRef, useCallback, useMemo } from 'react'
import { useOptionalHomeData } from './HomeTab/HomeDataContext.js'
import type { MyReport } from './MapTab/types.js'

const NON_TERMINAL: ReadonlySet<string> = new Set([...ACTIVE_REPORT_STATUSES, 'reopened'])
const RESPONDERS_ON_WAY_STATUSES: ReadonlySet<string> = new Set([
  'assigned',
  'acknowledged',
  'en_route',
])

function isNonTerminal(status: string): boolean {
  return status === 'queued' || NON_TERMINAL.has(status)
}

const DRAG_THRESHOLD = 4

interface DragStart {
  x: number
  y: number
  el: HTMLElement
}

interface ReportStatusPillProps {
  suppressResponderNotice?: boolean
}

export function ReportStatusPill(props: ReportStatusPillProps) {
  const homeData = useOptionalHomeData()
  if (homeData) return <ReportStatusPillView {...props} reports={homeData.reports} />
  return <ReportStatusPillWithReportsFromHook {...props} />
}

function ReportStatusPillWithReportsFromHook(props: ReportStatusPillProps) {
  const { reports } = useMyActiveReports()
  return <ReportStatusPillView {...props} reports={reports} />
}

// CPWA-03 preserves this inherited render path while splitting data ownership.
// fallow-ignore-next-line complexity
function ReportStatusPillView({
  reports,
  suppressResponderNotice = false,
}: ReportStatusPillProps & { reports: MyReport[] }) {
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const [isExpanded, setIsExpanded] = useState(false)
  const [showPulse, setShowPulse] = useState(() => {
    try {
      return !localStorage.getItem('pill-tapped')
    } catch {
      return true
    }
  })
  const [dismissedResponderNoticeKey, setDismissedResponderNoticeKey] = useState<string | null>(
    null,
  )
  const startRef = useRef<DragStart | null>(null)
  const movedRef = useRef(false)
  const wrapperRef = useRef<HTMLDivElement>(null)

  const activeReports = useMemo(() => reports.filter((r) => isNonTerminal(r.status)), [reports])
  const hasReports = activeReports.length > 0
  const responderNotice = useMemo(
    () =>
      [...activeReports]
        .filter((report) => RESPONDERS_ON_WAY_STATUSES.has(report.status))
        .sort((a, b) => (b.lastStatusAt ?? b.submittedAt) - (a.lastStatusAt ?? a.submittedAt))[0],
    [activeReports],
  )
  const responderNoticeKey = responderNotice
    ? `${responderNotice.id ?? responderNotice.publicRef}:${responderNotice.status}:${String(responderNotice.lastStatusAt ?? responderNotice.submittedAt)}`
    : null
  const showResponderNotice =
    !suppressResponderNotice &&
    responderNotice !== undefined &&
    responderNoticeKey !== null &&
    responderNoticeKey !== dismissedResponderNoticeKey

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    const el = wrapperRef.current
    if (!el) return
    el.setPointerCapture(e.pointerId)
    movedRef.current = false
    startRef.current = { x: e.clientX, y: e.clientY, el }
  }, [])

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!startRef.current) return
    const dx = e.clientX - startRef.current.x
    const dy = e.clientY - startRef.current.y
    if (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD) {
      movedRef.current = true
    }
    const { el } = startRef.current
    // Direct DOM manipulation — no React state, no re-renders during drag
    const currentTransform = new DOMMatrix(getComputedStyle(el).transform)
    el.style.transform = `translate3d(${String(currentTransform.m41 + dx)}px, ${String(currentTransform.m42 + dy)}px, 0)`
    startRef.current.x = e.clientX
    startRef.current.y = e.clientY
  }, [])

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    const el = wrapperRef.current
    if (!el) return
    el.releasePointerCapture(e.pointerId)
    startRef.current = null
  }, [])

  const handleClick = useCallback(() => {
    if (movedRef.current) {
      movedRef.current = false
      return
    }
    if (!isExpanded) {
      setIsExpanded(true)
      if (showPulse) {
        try {
          localStorage.setItem('pill-tapped', '1')
        } catch {
          /* noop - localStorage may be unavailable in private mode */
        }
        setShowPulse(false)
      }
      return
    }
    // Expanded + click = open the primary report's Response Thread.
    const sorted = [...activeReports].sort((a, b) => b.submittedAt - a.submittedAt)
    const primary = sorted[0]
    if (primary) {
      void navigate(`/track/${encodeURIComponent(primary.publicRef)}`)
    }
  }, [isExpanded, showPulse, activeReports, navigate])

  if (!hasReports) return null

  const sorted = [...activeReports].sort((a, b) => b.submittedAt - a.submittedAt)
  const primary = sorted[0]
  if (!primary) return null
  const extraCount = sorted.length - 1
  const stage = getOperationalStagePresentation(buildTrackingTimeline(primary).currentStage)
  const StageIcon = stage.icon
  const hazardLabel = (reportType: string) => t(getHazardTypePresentation(reportType).labelKey)
  const primaryHazard = hazardLabel(primary.reportType)

  return (
    <>
      {showResponderNotice && (
        <div className="fixed inset-0 z-[10000] bg-surface-900/60">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="responder-notice-title"
            lang={language}
            className="absolute left-1/2 top-1/2 w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-success-500/10 text-success-600">
                <Siren size={20} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 id="responder-notice-title" className="m-0 text-lg font-bold text-surface-900">
                  {t('pill.respondersTitle')}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-surface-700">
                  {responderNotice.municipalityLabel
                    ? t('pill.assignedIn', {
                        hazard: hazardLabel(responderNotice.reportType),
                        place: responderNotice.municipalityLabel,
                      })
                    : t('pill.assigned', { hazard: hazardLabel(responderNotice.reportType) })}
                </p>
              </div>
              <button
                type="button"
                aria-label={t('pill.dismiss')}
                className="rounded-full p-2 text-surface-500 active:bg-surface-100"
                onClick={() => {
                  setDismissedResponderNoticeKey(responderNoticeKey)
                }}
              >
                <X size={18} />
              </button>
            </div>
            <button
              type="button"
              className="mt-2 h-11 w-full rounded-lg border-none bg-brand-600 text-sm font-bold text-white"
              onClick={() => {
                setDismissedResponderNoticeKey(responderNoticeKey)
                void navigate(`/track/${encodeURIComponent(responderNotice.publicRef)}`)
              }}
            >
              {t('common.viewReport')}
            </button>
          </div>
        </div>
      )}
      <div
        ref={wrapperRef}
        lang={language}
        className="report-status-pill fixed z-toast touch-none select-none right-4 top-1/2 -translate-y-1/2"
      >
        <button
          type="button"
          onClick={handleClick}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className={`relative flex items-center justify-center rounded-full shadow-lg active:scale-95 transition-all duration-200 ${
            showPulse ? 'animate-pulse-glow' : ''
          } ${isExpanded ? 'bg-surface-900/90 px-4 py-2.5 gap-2' : 'w-12 h-12 bg-brand-600'}`}
          aria-label={
            isExpanded
              ? t('pill.viewActive', { hazard: primaryHazard })
              : t(activeReports.length === 1 ? 'pill.countOne' : 'pill.countMany', {
                  count: activeReports.length,
                })
          }
        >
          {isExpanded ? (
            <>
              <span className="text-white text-sm font-medium whitespace-nowrap">
                {primaryHazard}
                {primary.municipalityLabel ? ` · ${primary.municipalityLabel}` : ''}
              </span>
              <span
                className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold"
                style={{ color: stage.colorToken }}
              >
                <StageIcon size={13} aria-hidden="true" />
                {t(stage.labelKey)}
              </span>
              {extraCount > 0 && (
                <span className="text-xs font-bold text-surface-300">+{String(extraCount)}</span>
              )}
              <ChevronRight size={14} className="text-surface-300 flex-shrink-0" />
            </>
          ) : (
            <>
              <Bell size={20} className="text-white" />
              {extraCount > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 bg-danger-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                  {extraCount > 9 ? '9+' : String(extraCount + 1)}
                </span>
              )}
              <span
                className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-surface-900"
                style={{ color: stage.colorToken }}
              >
                <StageIcon size={11} aria-hidden="true" />
              </span>
            </>
          )}
        </button>
      </div>
    </>
  )
}
