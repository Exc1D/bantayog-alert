import {
  REPORT_TYPES_IN_FILIPINO,
  type DispatchIncident,
  type ReportPlace,
} from '@bantayog/shared-validators'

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

interface Alert {
  title: string
  body: string
  fil: { title: string; body: string }
}

const sentences = (...words: (string | false | undefined)[]) => words.filter(Boolean).join('. ')

/**
 * What a sleeping responder reads first: is anybody in danger, what is it, where.
 * One wording for the call, for a handover and for a second try.
 */
export function callAlert(
  incident: DispatchIncident | undefined,
  lifeSafety: { trapped?: unknown; injured?: unknown } | undefined,
): Alert {
  const isTrapped = lifeSafety?.trapped === true
  const isHurt = lifeSafety?.injured === true
  const danger = [isTrapped && 'trapped', isHurt && 'hurt'].filter(Boolean).join(' and ')
  const panganib = [isTrapped && 'na-trap', isHurt && 'nasaktan'].filter(Boolean).join(' at ')
  const landmark = incident?.landmark
  return {
    title: danger ? `Can you go? People are ${danger}` : 'Can you go?',
    body: sentences(
      incident && describeIncident(incident),
      landmark && `Near: ${landmark}`,
      'Open the app to answer.',
    ),
    fil: {
      title: panganib ? `Makakapunta ka ba? May ${panganib}` : 'Makakapunta ka ba?',
      body: sentences(
        incident && describeInFilipino(incident),
        landmark && `Malapit sa: ${landmark}`,
        'Buksan ang app para sumagot.',
      ),
    },
  }
}

const placeOf = ({ barangayId, municipalityLabel }: DispatchIncident) =>
  [barangayId, municipalityLabel].filter(Boolean).join(', ')

/** Where the stored word alone would say nothing: "Other in Daet". */
const CLEARER: Record<string, string> = {
  other: 'Emergency',
  medical: 'Medical emergency',
  structural: 'Damaged building',
  security: 'Crime or disturbance',
}

/** "Road blocked in Bagasbas, Daet" */
export function describeIncident(incident: DispatchIncident): string {
  const type = CLEARER[incident.reportType] ?? incident.reportType.replaceAll('_', ' ')
  const place = placeOf(incident)
  return type.charAt(0).toUpperCase() + type.slice(1) + (place ? ` in ${place}` : '')
}

/** "Baha sa Bagasbas, Daet" */
export function describeInFilipino(incident: DispatchIncident): string {
  const place = placeOf(incident)
  const type = REPORT_TYPES_IN_FILIPINO[incident.reportType] ?? 'Emergency'
  return type + (place ? ` sa ${place}` : '')
}
