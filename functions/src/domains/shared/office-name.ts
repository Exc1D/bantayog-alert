import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'
import type { AdminClaims } from '../dispatches/dispatch-scope.js'

/** What citizens call the office that speaks: "Daet MDRRMO", or the one of the province. */
export function officeName(claims: AdminClaims): string {
  if (claims.role === 'provincial_superadmin') return 'Camarines Norte PDRRMO'
  const town = CAMARINES_NORTE_MUNICIPALITIES.find(({ id }) => id === claims.municipalityId)
  return town ? `${town.label} MDRRMO` : 'MDRRMO'
}
