import { CAMARINES_NORTE_MUNICIPALITIES, kmBetween } from '@bantayog/shared-validators'
import { distance } from './words'

export const TOWNS = CAMARINES_NORTE_MUNICIPALITIES

export const townName = (id: string) => TOWNS.find((town) => town.id === id)?.label ?? id

// Further than this from the town hall is worth a question.
const FAR_KM = 20

/**
 * Why a place may not be in this town, in words, or nothing. We have no borders,
 * only the middle of each town, so it is a reason to ask and never to refuse.
 */
export function outsideTown(place: { lat: number; lng: number }, townId: string) {
  const town = TOWNS.find(({ id }) => id === townId)
  if (!town) return undefined
  const from = (one: (typeof TOWNS)[number]) => kmBetween(place, one.centroid)
  const [nearest] = [...TOWNS].sort((a, b) => from(a) - from(b))
  const away = `${distance(from(town))} from the middle of ${town.label}`
  if (from(town) > FAR_KM) return away
  return nearest && nearest !== town ? `${away}, and closer to ${nearest.label}` : undefined
}

/** The three kinds of admin. Everything on screen follows from this. */
export type Scope =
  | { level: 'agency'; uid: string; agencyId: string; townId: string }
  | { level: 'town'; uid: string; townId: string }
  | { level: 'province'; uid: string }

/** Null when the account has no admin role, or is missing its town or agency. */
export function scopeFrom(uid: string, claims: Record<string, unknown> | null): Scope | null {
  const id = (key: string) => {
    const value = claims?.[key]
    return typeof value === 'string' ? value : ''
  }
  const townId = id('municipalityId')
  const agencyId = id('agencyId')
  if (claims?.role === 'provincial_superadmin') return { level: 'province', uid }
  if (claims?.role === 'municipal_admin' && townId) return { level: 'town', uid, townId }
  if (claims?.role === 'agency_admin' && agencyId) return { level: 'agency', uid, agencyId, townId }
  return null
}
