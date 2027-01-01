import type { Severity } from './incidents'
import { DANGER, typeName } from './words'

/** What an incident can be, the most common first. */
const KINDS = [
  'flood',
  'fire',
  'accident',
  'medical',
  'landslide',
  'structural',
  'typhoon',
  'storm_surge',
  'earthquake',
  'security',
  'other',
] as const

export type Kind = (typeof KINDS)[number]

export const KIND_OPTIONS = KINDS.map((value) => ({ value, label: typeName(value) }))
export const DANGER_OPTIONS = (['high', 'medium', 'low'] as const).map((value) => ({
  value,
  label: DANGER[value],
}))

export const toKind = (value: string): Kind | undefined => KINDS.find((one) => one === value)
export const toDanger = (value: string): Severity | undefined =>
  DANGER_OPTIONS.find((one) => one.value === value)?.value
