import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'

export const TOWNS = CAMARINES_NORTE_MUNICIPALITIES

export const townName = (id: string) => TOWNS.find((town) => town.id === id)?.label ?? id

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
