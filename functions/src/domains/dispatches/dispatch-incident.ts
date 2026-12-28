import type { DispatchIncident, ReportPlace } from '@bantayog/shared-validators'

/**
 * What and where, for the responder's agency: it cannot read the report.
 * Never the description, which can name people.
 */
export function dispatchIncident(
  report: Record<string, unknown>,
  place: ReportPlace,
): DispatchIncident {
  const text = (value: unknown) => (typeof value === 'string' ? value : '')
  const { lat, lng } = (report.publicLocation ?? {}) as { lat?: unknown; lng?: unknown }
  return {
    reportType: text(report.reportType) || 'other',
    severity: text(report.severity) || 'medium',
    municipalityLabel: text(report.municipalityLabel) || text(report.municipalityId),
    barangayId: text(report.barangayId),
    ...(typeof lat === 'number' && typeof lng === 'number' && { location: { lat, lng } }),
    ...place,
  }
}

/**
 * What a sleeping responder reads first: is anybody in danger, what is it, where.
 * One wording for the call, for a handover and for a second try.
 */
export function callAlert(
  incident: DispatchIncident | undefined,
  lifeSafety: { trapped?: unknown; injured?: unknown } | undefined,
): { title: string; body: string } {
  const danger = [lifeSafety?.trapped === true && 'trapped', lifeSafety?.injured === true && 'hurt']
    .filter(Boolean)
    .join(' and ')
  return {
    title: danger ? `Can you go? People are ${danger}` : 'Can you go?',
    body: [
      incident && describeIncident(incident),
      incident?.landmark && `Near: ${incident.landmark}`,
    ]
      .filter(Boolean)
      .concat('Open the app to answer.')
      .join('. '),
  }
}

/** "Road blocked in Bagasbas, Daet" */
export function describeIncident({
  reportType,
  barangayId,
  municipalityLabel,
}: DispatchIncident): string {
  const type = reportType.replaceAll('_', ' ')
  const place = [barangayId, municipalityLabel].filter(Boolean).join(', ')
  return type.charAt(0).toUpperCase() + type.slice(1) + (place ? ` in ${place}` : '')
}
