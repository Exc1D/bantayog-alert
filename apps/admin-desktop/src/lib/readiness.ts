import type { Responder } from './incidents'
import type { OfficeAccount } from './offices'
import { count } from './words'

/** Something that a town still has to set up, and where that is done. */
export interface Gap {
  text: string
  to: string
}

interface Known {
  hotline: string
  shelters: readonly unknown[]
}

/** With one person, nobody sees the reports while that one sleeps. */
function accountGap(here: number): string | undefined {
  if (here === 0) return 'Nobody has an office account'
  return here === 1 ? 'Only one person has an office account' : undefined
}

function responderGap(here: Responder[]): string | undefined {
  if (here.length === 0) return 'No responders yet'
  const silent = here.filter(({ canReceiveAlerts }) => !canReceiveAlerts).length
  return silent > 0
    ? `${String(silent)} of ${count(here.length, 'responder')} cannot be rung by the app`
    : undefined
}

/** What goes wrong in this town on the day of the storm, if nobody does it before. */
export function gapsOf(
  townId: string,
  town: Known,
  {
    offices,
    responders,
    townsSeen,
    phones,
  }: {
    offices: OfficeAccount[]
    responders: Responder[]
    /** When somebody of each town last had this app open. Undefined while it is not known. */
    townsSeen: Record<string, number> | undefined
    /** How many phones ring for a warning there. Undefined while it is not known. */
    phones?: number | undefined
  },
): Gap[] {
  const accounts = offices.filter(
    (one) => one.active && one.role === 'municipal_admin' && one.townId === townId,
  )
  const people = responders.filter((one) => one.active && one.townId === townId)
  const isNew = accounts.length > 0 && townsSeen !== undefined && !(townId in townsSeen)
  const gaps = [
    { text: accountGap(accounts.length), to: '/offices' },
    { text: isNew ? 'Nobody there has opened this app yet' : undefined, to: '/offices' },
    { text: town.hotline ? undefined : 'No hotline for citizens', to: '/public?show=hotline' },
    { text: responderGap(people), to: `/responders?town=${townId}` },
    {
      text: town.shelters.length > 0 ? undefined : 'No evacuation center',
      to: '/public?show=shelters',
    },
    {
      text: phones === 0 ? 'No phone from that town rings for a warning yet' : undefined,
      to: '/public',
    },
  ]
  return gaps.flatMap(({ text, to }) => (text ? [{ text, to }] : []))
}
