import type { MessageKey } from '../../utils/translations.js'
export type ReportReadinessLevel = 'good' | 'needs-attention'

interface ReportReadinessInput {
  reportType: string
  description: string
  peopleInjured: boolean
  peopleTrapped: boolean
  locationMethod: 'gps' | 'manual'
  location: { lat: number; lng: number }
  photoAttached: boolean
  municipalityLabel?: string
  barangayId?: string
  nearestLandmark?: string
}

interface ReportReadiness {
  level: ReportReadinessLevel
  /** Message keys, rendered in the chosen language. */
  lines: MessageKey[]
}

function hasText(value: string | undefined): boolean {
  return Boolean(value?.trim())
}

function hasUsableGpsLocation(location: { lat: number; lng: number }): boolean {
  return (
    Number.isFinite(location.lat) &&
    Number.isFinite(location.lng) &&
    !(location.lat === 0 && location.lng === 0)
  )
}

export function buildReportReadiness(input: ReportReadinessInput): ReportReadiness {
  const hasIncidentType = input.reportType.trim().length > 0
  const hasDescription = input.description.trim().length > 0
  const hasManualLocation =
    hasText(input.municipalityLabel) || hasText(input.barangayId) || hasText(input.nearestLandmark)
  const hasLocation =
    hasManualLocation || (input.locationMethod === 'gps' && hasUsableGpsLocation(input.location))
  const lines: MessageKey[] = []

  if (!hasLocation) {
    lines.push('readiness.noLocation')
  } else if (hasIncidentType && !hasDescription) {
    lines.push('readiness.addDescription')
  } else if (hasIncidentType) {
    lines.push('readiness.complete')
  } else {
    lines.push('readiness.addType')
  }

  if (!input.photoAttached) {
    lines.push('readiness.photoSafe')
  }

  if (input.peopleInjured || input.peopleTrapped) {
    lines.push('readiness.urgent')
  }

  return {
    level: hasLocation && hasIncidentType ? 'good' : 'needs-attention',
    lines,
  }
}
