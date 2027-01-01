import { createContext, useCallback, useContext, useEffect, useRef } from 'react'
import { Building2, KeyRound, Megaphone, Siren, Users, type LucideIcon } from 'lucide-react'
import { useLive } from '../data/LiveData'
import type { Team } from '../lib/incidents'
import type { Scope } from '../lib/scope'

export interface Office {
  /** Opens the public warning form, filled in from an incident if given. */
  warnPublic: (about?: { townId: string; incidentId: string }) => void
  markSeen: (id: string) => void
  isSeen: (id: string) => boolean
  /** Tells whoever pressed SOS that somebody here has it. */
  seeSos: (teams: Team[]) => void
}

export const OfficeContext = createContext<Office | null>(null)

export function useOffice(): Office {
  const office = useContext(OfficeContext)
  if (!office) throw new Error('useOffice must be used inside Shell')
  return office
}

/** For whoever has this incident open or touches it. Just leaving it open does not count. */
export function useSeeSos(incidentId: string | undefined): () => void {
  const { around } = useLive()
  const { seeSos } = useOffice()
  const open = useRef<Team[]>([])
  useEffect(() => {
    open.current = incidentId ? around(incidentId).sos : []
  })
  return useCallback(() => {
    if (incidentId) seeSos(open.current)
  }, [incidentId, seeSos])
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
const OFFICES: NavItem = { to: '/offices', label: 'Offices', Icon: KeyRound }

export const NAV: Record<Scope['level'], NavItem[]> = {
  agency: [INCIDENTS, RESPONDERS],
  town: [INCIDENTS, RESPONDERS, PUBLIC],
  province: [TOWNS, INCIDENTS, RESPONDERS, PUBLIC, OFFICES],
}
