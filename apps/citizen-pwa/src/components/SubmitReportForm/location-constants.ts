import {
  CAMARINES_NORTE_BARANGAYS,
  CAMARINES_NORTE_MUNICIPALITIES,
} from '@bantayog/shared-validators'

export const FALLBACK_BARANGAYS = CAMARINES_NORTE_BARANGAYS

export const MUNICIPALITY_LABELS = Object.fromEntries(
  CAMARINES_NORTE_MUNICIPALITIES.map((m) => [m.id, m.label]),
)

export const MUNI_LABELS_SORTED = [...CAMARINES_NORTE_MUNICIPALITIES]
  .sort((a, b) => a.label.localeCompare(b.label))
  .map((m) => ({ id: m.id, label: m.label }))

/** In the order of the alphabet. None for a town that is not known. */
export const barangaysOf = (townId: string): string[] =>
  CAMARINES_NORTE_BARANGAYS.filter(
    ({ municipality }) => municipality === MUNICIPALITY_LABELS[townId],
  )
    .map(({ name }) => name)
    .sort((a, b) => a.localeCompare(b))
