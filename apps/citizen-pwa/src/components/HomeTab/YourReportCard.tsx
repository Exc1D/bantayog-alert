import { useLanguage } from '../../hooks/useLanguage.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import type { MyReport } from '../MapTab/types.js'
import { ReportRow } from '../ReportRow.js'

function lastChange(report: MyReport): number {
  return report.lastStatusAt ?? report.submittedAt
}

/** The person's latest report. Nothing if they have none. */
export function YourReportCard({ reports }: { reports: MyReport[] }) {
  const { t } = useLanguage()
  const report = [...reports].sort((a, b) => lastChange(b) - lastChange(a))[0]
  if (!report) return null
  const hazard = t(getHazardTypePresentation(report.reportType).labelKey)
  return <ReportRow report={report} detail={`${t('home.report.title')}: ${hazard}`} />
}
