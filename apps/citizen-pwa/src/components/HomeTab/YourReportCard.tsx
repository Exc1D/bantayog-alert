import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import {
  getHazardTypePresentation,
  getOperationalStagePresentation,
} from '../../utils/status-registry.js'
import type { MyReport } from '../MapTab/types.js'

const REPORT_STAGE_BY_STATUS: Record<MyReport['status'], string> = {
  acknowledged: 'response_coordinated',
  assigned: 'response_coordinated',
  awaiting_verify: 'being_reviewed',
  cancelled: 'not_accepted',
  cancelled_false_report: 'not_accepted',
  closed: 'addressed',
  draft_inbox: 'saved',
  en_route: 'response_coordinated',
  merged_as_duplicate: 'not_accepted',
  new: 'received',
  on_scene: 'response_coordinated',
  queued: 'saved',
  rejected: 'not_accepted',
  reopened: 'being_reviewed',
  resolved: 'addressed',
  verified: 'being_reviewed',
}

function lastChange(report: MyReport): number {
  return report.lastStatusAt ?? report.submittedAt
}

/** The person's latest report and how far it has got. Nothing if they have none. */
export function YourReportCard({ reports }: { reports: MyReport[] }) {
  const { t } = useLanguage()
  const report = [...reports].sort((a, b) => lastChange(b) - lastChange(a))[0]
  if (!report) return null

  const stage = getOperationalStagePresentation(REPORT_STAGE_BY_STATUS[report.status])
  const hazard = getHazardTypePresentation(report.reportType)
  return (
    <Link
      to={`/track/${encodeURIComponent(report.publicRef)}`}
      className="flex min-h-16 items-center gap-3 rounded-2xl bg-brand-100 px-4 py-2.5 text-surface-900 no-underline"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
        <hazard.icon size={24} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-surface-700">
          {t('home.report.title')}: {t(hazard.labelKey)}
        </span>
        <span className="flex items-center gap-1.5 text-base font-bold leading-tight">
          <stage.icon size={17} className="shrink-0 text-brand-600" />
          {t(stage.labelKey)}
        </span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
    </Link>
  )
}
