import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'
import type { MessageKey } from '../../utils/translations.js'
import type { Step2Data } from './useReportWizard.js'

export type PlaceChoice = 'here' | 'near' | 'elsewhere'
interface LatLng {
  lat: number
  lng: number
}

/** Where it is, in the person's own terms. Null choice: not answered yet. */
export interface PlaceAnswer {
  choice: PlaceChoice | null
  gps: LatLng | null
  townId: string
  barangay: string
  landmark: string
}

export type ReportPlace = Omit<Step2Data, 'reporterMsisdn'>

// Farther than this from every town center, the phone is outside the province.
const PROVINCE_REACH_KM = 60
const KM_PER_DEGREE = 111

interface Town {
  id: string
  label: string
}

/** The closest town center, or null when the phone is not in Camarines Norte. */
export function nearestTown({ lat, lng }: LatLng): Town | null {
  let nearest: (Town & { km: number }) | null = null
  for (const { id, label, centroid } of CAMARINES_NORTE_MUNICIPALITIES) {
    const north = (centroid.lat - lat) * KM_PER_DEGREE
    const east = (centroid.lng - lng) * KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180)
    const km = Math.hypot(north, east)
    if (!nearest || km < nearest.km) nearest = { id, label, km }
  }
  return nearest && nearest.km <= PROVINCE_REACH_KM ? nearest : null
}

export function whatPlaceNeeds({ choice, gps, townId }: PlaceAnswer): MessageKey | null {
  if (!choice) return 'place.missingChoice'
  if (choice === 'elsewhere') return townId ? null : 'place.missingTown'
  return gps ? null : 'place.finding'
}

/** Null while the place is not known well enough to send. */
export function toReportPlace(answer: PlaceAnswer): ReportPlace | null {
  if (!answer.choice) return null
  const landmark = answer.landmark.trim()
  const nearby = landmark ? { nearestLandmark: landmark } : {}
  if (answer.choice !== 'elsewhere') {
    if (!answer.gps) return null
    return {
      location: answer.gps,
      locationMethod: 'gps',
      // GPS says where the phone is. Unless the person says it happens right
      // there, that is only near it; the server then asks for a follow-up.
      locationConfidence: answer.choice === 'here' ? 'exact' : 'approximate',
      ...nearby,
    }
  }
  const town = CAMARINES_NORTE_MUNICIPALITIES.find(({ id }) => id === answer.townId)
  if (!town) return null
  return {
    location: town.centroid,
    locationMethod: 'manual',
    locationConfidence: 'manual',
    municipalityId: town.id,
    municipalityLabel: town.label,
    ...(answer.barangay ? { barangayId: answer.barangay } : {}),
    ...nearby,
  }
}

/** Whether the reporter is with the people; unknown until they say where it is. */
export function isWithThem(choice: PlaceChoice | null): { reporterOnScene?: boolean } {
  return choice ? { reporterOnScene: choice === 'here' } : {}
}

const CHOICES = {
  exact: 'here',
  approximate: 'near',
  manual: 'elsewhere',
} as const satisfies Record<ReportPlace['locationConfidence'], PlaceChoice>

export function choiceOf({ locationConfidence }: ReportPlace): PlaceChoice {
  return CHOICES[locationConfidence]
}
