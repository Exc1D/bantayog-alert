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
