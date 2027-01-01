import { useTownRecord, type TownRecord } from './useTownRecord.js'

export interface MunicipalityContact {
  label: string
  hotline: string
}

// Project-wide fallback shown when:
// - Firebase isn't configured
// - municipalityId is unknown
// - the municipality doc lacks the new contact fields (pre-migration window)
export const DEFAULT_CONTACT: MunicipalityContact = {
  label: 'Daet MDRRMO',
  hotline: '(054) 721-1216',
}

/** The fallback is Daet's own number. Under any other town it reads as a mistake. */
export function hasOwnHotline(contact: MunicipalityContact, townId: string | undefined): boolean {
  return contact !== DEFAULT_CONTACT || townId === 'daet'
}

function pickString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function toContact(data: TownRecord | undefined): MunicipalityContact {
  if (!data) return DEFAULT_CONTACT
  const hotline = pickString(data.mdrrmoHotline)
  // The fallback number is Daet's: never show it under another town's name.
  if (!hotline) return DEFAULT_CONTACT
  const label = pickString(data.mdrrmoLabel) ?? `${pickString(data.label) ?? 'MDRRMO'} MDRRMO`
  return { label, hotline }
}

/** The office to call in this town, or DEFAULT_CONTACT while it is not known. */
export function useMunicipalityContact(municipalityId: string | undefined): MunicipalityContact {
  return toContact(useTownRecord(municipalityId))
}
