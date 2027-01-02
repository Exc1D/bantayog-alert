import type { Firestore } from 'firebase-admin/firestore'
import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'

interface GeoPoint {
  lat: number
  lng: number
}

interface MunicipalityDoc {
  id: string
  label: string
  centroid?: GeoPoint
}

export interface ReverseGeocodeResult {
  municipalityId: string
  municipalityLabel: string
  barangayId: string
}

let cachedMunis: MunicipalityDoc[] | null = null

async function loadMunicipalities(db: Firestore): Promise<MunicipalityDoc[]> {
  if (cachedMunis) return cachedMunis
  const snap = await db.collection('municipalities').get()
  const saved = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MunicipalityDoc, 'id'>) }))
  // A town that nobody has set up yet still has people who report from there.
  const others = CAMARINES_NORTE_MUNICIPALITIES.filter(({ id }) => !saved.some((m) => m.id === id))
  cachedMunis = [...saved, ...others]
  return cachedMunis
}

function squaredDistance(a: GeoPoint, b: GeoPoint): number {
  const dLat = a.lat - b.lat
  const dLng = a.lng - b.lng
  return dLat * dLat + dLng * dLng
}

export async function reverseGeocodeToMunicipality(
  db: Firestore,
  location: GeoPoint,
): Promise<ReverseGeocodeResult | null> {
  const munis = await loadMunicipalities(db)

  let nearest: MunicipalityDoc | null = null
  let nearestDist = Infinity

  for (const m of munis) {
    if (!m.centroid) continue
    const dist = squaredDistance(location, m.centroid)
    if (dist < nearestDist) {
      nearestDist = dist
      nearest = m
    }
  }

  if (!nearest?.centroid) return null

  const MAX_SQUARED_DIST = 1.0
  if (nearestDist > MAX_SQUARED_DIST) return null

  return {
    municipalityId: nearest.id,
    municipalityLabel: nearest.label,
    barangayId: 'unknown',
  }
}
