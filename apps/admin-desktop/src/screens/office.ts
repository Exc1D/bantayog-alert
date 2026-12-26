import { createContext, useContext } from 'react'
import { Building2, Megaphone, Siren, Users, type LucideIcon } from 'lucide-react'
import type { Scope } from '../lib/scope'

export interface Office {
  /** Opens the public warning form, filled in from an incident if given. */
  warnPublic: (about?: { townId: string; incidentId: string }) => void
  markSeen: (id: string) => void
  isSeen: (id: string) => boolean
  /** When each town's office last had this app open. Only the province is told. */
  townsSeen: Record<string, number> | undefined
}

export const OfficeContext = createContext<Office | null>(null)

export function useOffice(): Office {
  const office = useContext(OfficeContext)
  if (!office) throw new Error('useOffice must be used inside Shell')
  return office
}

interface NavItem {
  to: string
  label: string
  Icon: LucideIcon
}

const INCIDENTS: NavItem = { to: '/incidents', label: 'Incidents', Icon: Siren }
const RESPONDERS: NavItem = { to: '/responders', label: 'Responders', Icon: Users }
const PUBLIC: NavItem = { to: '/public', label: 'Public info', Icon: Megaphone }
const TOWNS: NavItem = { to: '/towns', label: 'Towns', Icon: Building2 }

export const NAV: Record<Scope['level'], NavItem[]> = {
  agency: [INCIDENTS, RESPONDERS],
  town: [INCIDENTS, RESPONDERS, PUBLIC],
  province: [TOWNS, INCIDENTS, RESPONDERS, PUBLIC],
}
