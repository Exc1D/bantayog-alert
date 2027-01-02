import { useLanguage } from '../../hooks/useLanguage.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import { waitingFor } from '../../lib/report-talk.js'
import { useSavedStories } from '../../lib/story-store.js'
import type { MyReport } from '../MapTab/types.js'
import { ReportRow } from '../ReportRow.js'

function lastChange(report: MyReport): number {
  return report.lastStatusAt ?? report.submittedAt
}

const isWaiting = (report: MyReport) => Number(waitingFor(report) !== null)

/** The report that waits for them, or else their latest. Nothing if they have none. */
export function YourReportCard({ reports }: { reports: MyReport[] }) {
  const { t } = useLanguage()
  useSavedStories()
  const report = [...reports].sort(
    (a, b) => isWaiting(b) - isWaiting(a) || lastChange(b) - lastChange(a),
  )[0]
  if (!report) return null
  const hazard = t(getHazardTypePresentation(report.reportType).labelKey)
  return <ReportRow report={report} detail={`${t('home.report.title')}: ${hazard}`} />
}
