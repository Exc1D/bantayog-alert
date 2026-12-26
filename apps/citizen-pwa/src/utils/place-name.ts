import type { PublicIncident } from '../components/MapTab/types.js'

/** "Lag-on, Daet". The server writes "unknown" when nobody gave a barangay. */
export function placeName({
  barangayId,
  municipalityLabel,
}: Pick<PublicIncident, 'barangayId' | 'municipalityLabel'>): string {
  const barangay = barangayId === 'unknown' ? '' : barangayId
  return [barangay, municipalityLabel].filter(Boolean).join(', ')
}
