import { recall, remember } from '../lib/remember'
import { useTownRecord } from './useTownRecord'

export interface Office {
  name: string
  /** For a tel: link. */
  phone: string
}

export const NATIONAL: Office = { name: '911', phone: '911' }
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const isOffice = (office: Partial<Office> | null): office is Office =>
  Boolean(office?.name && office.phone)

function toOffice({ mdrrmoHotline, mdrrmoLabel }: Record<string, unknown>): Office {
  const phone = text(mdrrmoHotline).replace(/[^+\d]/g, '')
  const office = phone ? { name: text(mdrrmoLabel) || 'the office', phone } : NATIONAL
  remember('office', office)
  return office
}

/**
 * Whom to call. A town without a number gets 911, so that the button always
 * reaches somebody. The number is kept on the phone: without signal for data
 * there can still be signal for a call.
 */
export function useOffice(townId: string | undefined): Office {
  const found = useTownRecord('office', townId, toOffice)
  // Nobody told us which town: the office they had last is a better guess than none.
  const office = townId ? found : (recall('office') as Partial<Office> | null)
  return isOffice(office) ? office : NATIONAL
}
