import type { Firestore } from 'firebase-admin/firestore'
import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'

interface GeoPoint {
  lat: number
  lng: number
}

interface MunicipalityDoc {
  id: string
  label: string
  centroid: GeoPoint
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
  const saved = new Map(
    snap.docs.map((d) => [d.id, d.data() as Partial<Omit<MunicipalityDoc, 'id'>>]),
  )
  // A town that nobody has set up yet still has people who report from there, and a record
  // that only holds a hotline does not say where the town is.
  cachedMunis = CAMARINES_NORTE_MUNICIPALITIES.map(({ id, label, centroid }) => ({
    id,
    label: saved.get(id)?.label ?? label,
    centroid: saved.get(id)?.centroid ?? centroid,
  }))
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
    const dist = squaredDistance(location, m.centroid)
    if (dist < nearestDist) {
      nearestDist = dist
      nearest = m
    }
  }

  if (!nearest) return null

  const MAX_SQUARED_DIST = 1.0
  if (nearestDist > MAX_SQUARED_DIST) return null

  return {
    municipalityId: nearest.id,
    municipalityLabel: nearest.label,
    barangayId: 'unknown',
  }
}
