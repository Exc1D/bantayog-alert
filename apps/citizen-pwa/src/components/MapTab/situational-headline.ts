import type { MessageKey } from '../../utils/translations.js'

interface SituationalHeadlineInput {
  alertCount: number
  incidentCount: number
  municipalityLabel?: string
}

export interface SituationalHeadline {
  key: MessageKey
  vars: Record<string, string | number>
}

export function buildSituationalHeadline({
  alertCount,
  incidentCount,
  municipalityLabel,
}: SituationalHeadlineInput): SituationalHeadline {
  if (alertCount > 0) {
    return {
      key: alertCount === 1 ? 'map.headline.alertsOne' : 'map.headline.alertsMany',
      vars: { count: alertCount },
    }
  }

  if (incidentCount > 0) {
    return {
      key: incidentCount === 1 ? 'map.headline.incidentsOne' : 'map.headline.incidentsMany',
      vars: { count: incidentCount },
    }
  }

  const place = municipalityLabel?.trim() ?? ''
  return place.length > 0
    ? { key: 'map.headline.calm', vars: { place } }
    : { key: 'map.headline.calmThisArea', vars: {} }
}
