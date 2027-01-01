import {
  sheltersOf,
  townNumbersOf,
  type Shelter,
  type TownNumber,
} from '@bantayog/shared-validators'
import { useTownRecord } from './useTownRecord'

export interface TownHelp {
  /** Where people can go, open ones first. */
  shelters: Shelter[]
  /** Police, fire, hospital. */
  numbers: TownNumber[]
  /** False while nothing was ever loaded: then "none" would be a guess. */
  isKnown: boolean
}

const read = ({ shelters = null, numbers = null }: Record<string, unknown>) => ({
  shelters,
  numbers,
})

/** What the office tells everybody about help in its town. */
export function useTownHelp(townId: string | undefined): TownHelp {
  const fields = useTownRecord('help', townId, read)
  return {
    shelters: sheltersOf(fields ?? undefined),
    numbers: townNumbersOf(fields ?? undefined),
    isKnown: fields !== null,
  }
}
