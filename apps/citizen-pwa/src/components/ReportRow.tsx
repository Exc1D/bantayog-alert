import { Link } from 'react-router-dom'
import { ChevronRight, MessageCircleQuestion } from 'lucide-react'
import { useLanguage } from '../hooks/useLanguage.js'
import { waitingFor } from '../lib/report-talk.js'
import { useSavedStories } from '../lib/story-store.js'
import {
  getHazardTypePresentation,
  getOperationalStagePresentation,
} from '../utils/status-registry.js'
import { buildTrackingTimeline } from '../utils/tracking-timeline.js'
import type { MyReport } from './MapTab/types.js'

const WAITS = { wrote: 'row.wrote', asks: 'row.asks', solved: 'row.solved' } as const

/** One of the person's own reports and how far it has got. Opens its tracking page. */
export function ReportRow({ report, detail }: { report: MyReport; detail: string }) {
  const { t } = useLanguage()
  useSavedStories()
  const hazard = getHazardTypePresentation(report.reportType)
  const stage = getOperationalStagePresentation(buildTrackingTimeline(report).currentStage)
  const waits = waitingFor(report)
  const Mark = waits ? MessageCircleQuestion : stage.icon
  return (
    <Link
      to={`/track/${encodeURIComponent(report.publicRef)}`}
      className={`flex min-h-[72px] items-center gap-3 rounded-3xl px-4 py-3 text-surface-900 no-underline ${
        waits ? 'bg-[#FFC93C]' : 'bg-brand-100'
      }`}
    >
      <span
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
        style={{ backgroundColor: hazard.colorToken }}
      >
        <hazard.icon size={26} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm leading-snug ${waits ? '' : 'text-surface-700'}`}>
          {detail}
        </span>
        <span className="mt-0.5 flex items-start gap-1.5 text-base font-bold leading-tight">
          <Mark size={18} className={`mt-px shrink-0 ${waits ? '' : 'text-brand-600'}`} />
          {t(waits ? WAITS[waits] : stage.labelKey)}
        </span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
    </Link>
  )
}
