import {
  reportTriageSchema,
  vulnerableGroupSchema,
  type ReportTriage,
  type VulnerableGroup,
} from '@bantayog/shared-validators'

/** The optional "who needs help, and where" answers that follow "trapped / injured". */
export type RescueDetails = Pick<
  ReportTriage,
  'peopleNeedingHelp' | 'vulnerableGroups' | 'peoplePosition' | 'reporterOnScene'
>

/**
 * Keeps only well-formed rescue details. Used wherever these answers cross a
 * storage boundary (wizard snapshot, draft, outbox payload): the server checks
 * triage strictly, so one bad value would get the whole report rejected, and
 * a rejected report stops being retried. Dropping the detail is always safer.
 */
export function pickRescueDetails(source: unknown): RescueDetails {
  if (source === null || typeof source !== 'object') return {}
  const value = source as Record<string, unknown>
  const detail = reportTriageSchema.shape
  const peopleNeedingHelp = detail.peopleNeedingHelp.safeParse(value.peopleNeedingHelp).data
  const peoplePosition = detail.peoplePosition.safeParse(value.peoplePosition).data
  const reporterOnScene = detail.reporterOnScene.safeParse(value.reporterOnScene).data
  const vulnerableGroups = Array.isArray(value.vulnerableGroups)
    ? [
        ...new Set(
          value.vulnerableGroups.filter(
            (group): group is VulnerableGroup => vulnerableGroupSchema.safeParse(group).success,
          ),
        ),
      ]
    : []
  return {
    ...(peopleNeedingHelp !== undefined ? { peopleNeedingHelp } : {}),
    ...(vulnerableGroups.length > 0 ? { vulnerableGroups } : {}),
    ...(peoplePosition !== undefined ? { peoplePosition } : {}),
    ...(reporterOnScene !== undefined ? { reporterOnScene } : {}),
  }
}
