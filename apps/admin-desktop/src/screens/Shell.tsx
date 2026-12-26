import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import {
  BellOff,
  BellRing,
  Building2,
  LogOut,
  Megaphone,
  Search,
  Siren,
  Users,
  WifiOff,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '@bantayog/shared-ui'
import { useAlarm } from '../data/useAlarm'
import { useLive } from '../data/LiveData'
import { useNow } from '../data/useNow'
import { useSeen } from '../data/useSeen'
import {
  alarmKeys,
  groupOf,
  hasSos,
  problemWith,
  requestState,
  teamProblem,
} from '../lib/incidents'
import { townName, type Scope } from '../lib/scope'
import { countdown, typeName } from '../lib/words'
import { Button } from '../ui/ui'
import { useNotices } from '../ui/Notices'
import { WarnDialog } from './WarnDialog'

const SearchBox = lazy(() => import('./SearchBox'))

interface Office {
  /** Opens the public warning form, filled in from an incident if given. */
  warnPublic: (about?: { townId: string; incidentId: string }) => void
  markSeen: (id: string) => void
  isSeen: (id: string) => boolean
}

const OfficeContext = createContext<Office | null>(null)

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

function useOfficeName(): { name: string; level: string } {
  const { scope, agencies } = useLive()
  if (scope.level === 'province') return { name: 'PDRRMO', level: 'Camarines Norte' }
  if (scope.level === 'town') {
    return { name: `${townName(scope.townId)} MDRRMO`, level: 'Town admin' }
  }
  return {
    name: agencies.get(scope.agencyId)?.name ?? scope.agencyId.toUpperCase(),
    level: 'Agency admin',
  }
}

/** What is waiting for a person, and what should ring until someone looks. */
function useWaiting() {
  const { scope, incidents, teams, teamsOn, requests } = useLive()
  const now = useNow()
  return useMemo(() => {
    if (scope.level === 'agency') {
      const asked = requests.filter((request) => requestState(request, now) === 'pending')
      const cases = [...new Set(teams.map((team) => team.incidentId))]
      const troubled = cases.flatMap((id) => {
        const problem = teamProblem(teamsOn(id), now)
        return problem ? [`${id}:${problem}`] : []
      })
      const keys = [...asked.map((request) => request.id), ...troubled]
      return { waiting: keys.length, keys, arrivals: [] }
    }
    const { level } = scope
    const waiting = incidents.filter((incident) => {
      const on = teamsOn(incident.id)
      const group = groupOf(incident, on)
      return group === 'check' || group === 'send' || problemWith(incident, on, now) !== null
    })
    return {
      waiting: waiting.length,
      keys: incidents.flatMap((incident) => alarmKeys(incident, teamsOn(incident.id), now, level)),
      arrivals: level === 'town' ? incidents.map((incident) => incident.id) : [],
    }
  }, [scope, incidents, teams, teamsOn, requests, now])
}

function SosBar() {
  const { teams, responder } = useLive()
  return teams.filter(hasSos).map((team) => {
    const where = team.incident
      ? `${typeName(team.incident.type)}, ${[team.incident.barangay, team.incident.town].filter(Boolean).join(', ')}`
      : ''
    return (
      <div
        key={team.dispatchId}
        role="alert"
        className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-stop px-4 py-3 text-white"
      >
        <Siren size={24} className="shrink-0" aria-hidden="true" />
        <p className="flex-1 text-[17px] font-bold">
          SOS: {responder(team.responderUid)?.name ?? 'A responder'} is in danger.{' '}
          <span className="font-medium">{where}</span>
        </p>
        <Link
          to={`/incidents/${team.incidentId}`}
          className="grid min-h-11 place-items-center rounded-lg bg-white px-5 font-bold text-stop"
        >
          Help them now
        </Link>
      </div>
    )
  })
}

function AlarmButton({ alarm, ringing }: { alarm: ReturnType<typeof useAlarm>; ringing: boolean }) {
  const now = useNow(1_000)
  const quiet = alarm.quietUntil > now
  if (alarm.blocked) {
    return (
      <Button
        look="warn"
        className="whitespace-nowrap px-3 sm:px-4"
        title="Ring when something is urgent"
        onClick={alarm.turnOn}
      >
        <BellRing size={18} aria-hidden="true" />
        <span>
          <span className="sm:hidden">Sound</span>
          <span className="hidden sm:inline">Turn on sound</span>
        </span>
      </Button>
    )
  }
  if (quiet) {
    return (
      <Button onClick={alarm.turnOn} title="Turn the sound back on">
        <BellOff size={18} aria-hidden="true" /> Quiet {countdown(alarm.quietUntil, now)}
      </Button>
    )
  }
  return (
    <Button
      look={ringing ? 'plain' : 'bare'}
      onClick={alarm.quietForAWhile}
      title="Quiet for 10 minutes"
      className="whitespace-nowrap px-3"
    >
      <BellRing size={18} className={ringing ? 'text-alarm' : ''} aria-hidden="true" />
      <span className={ringing ? '' : 'sr-only'}>Quiet 10 min</span>
    </Button>
  )
}

function Tabs({ waiting, place }: { waiting: number; place: 'top' | 'bottom' }) {
  const { scope } = useLive()
  return (
    <nav
      aria-label="Main"
      className={
        place === 'top'
          ? 'hidden h-full items-stretch gap-1 lg:flex'
          : 'flex shrink-0 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden'
      }
    >
      {NAV[scope.level].map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            [
              'relative flex items-center justify-center whitespace-nowrap font-semibold transition-colors',
              place === 'top'
                ? 'gap-2 border-b-2 px-3 text-[15px] xl:px-4'
                : 'min-h-16 flex-1 flex-col gap-0.5 border-t-2 text-[13px]',
              isActive ? 'border-info text-ink' : 'border-transparent text-soft hover:text-ink',
            ].join(' ')
          }
        >
          <Icon
            size={place === 'top' ? 18 : 22}
            className={place === 'top' ? 'hidden xl:block' : ''}
            aria-hidden="true"
          />
          {label}
          {to === '/incidents' && waiting > 0 && (
            <span
              className={`tnum grid h-5 min-w-5 place-items-center rounded-full bg-stop px-1.5 text-[12px] font-bold text-white ${place === 'bottom' ? 'absolute left-1/2 top-1.5 ml-2' : ''}`}
            >
              {waiting}
              <span className="sr-only"> waiting</span>
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

export function Shell() {
  const { signOut } = useAuth()
  const { scope, stale, ready } = useLive()
  const notices = useNotices()
  const { name, level } = useOfficeName()
  const { isSeen, markSeen } = useSeen()
  const { waiting, keys, arrivals } = useWaiting()
  const ring = keys.filter((key) => !isSeen(key))
  const alarm = useAlarm(ring, arrivals)
  const [searching, setSearching] = useState(false)
  const [warning, setWarning] = useState<{ townId?: string; incidentId?: string } | null>(null)
  const canWarn = scope.level !== 'agency'

  useEffect(() => {
    document.title = `${waiting > 0 ? `(${String(waiting)}) ` : ''}Bantayog Command`
  }, [waiting])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearching(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const warnPublic = useCallback<Office['warnPublic']>((about) => {
    setWarning(about ?? {})
  }, [])
  const office = useMemo(() => ({ warnPublic, markSeen, isSeen }), [warnPublic, markSeen, isSeen])
  const leave = useCallback(() => {
    signOut().catch(notices.failed)
  }, [signOut, notices])

  return (
    <OfficeContext.Provider value={office}>
      <div className="flex h-dvh flex-col overflow-hidden">
        <SosBar />
        {stale && (
          <p
            role="status"
            className="flex items-center justify-center gap-2 bg-warn px-4 py-2 text-center font-semibold text-black"
          >
            <WifiOff size={18} aria-hidden="true" /> No connection. This may be old. Use radio or
            phone until it is back.
          </p>
        )}
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line bg-panel px-4 lg:gap-5">
          <div className="min-w-0 leading-tight lg:min-w-fit">
            <p className="truncate text-[16px] font-bold">{name}</p>
            <p className="truncate text-[13px] text-quiet">{level}</p>
          </div>
          <Tabs waiting={waiting} place="top" />
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setSearching(true)
              }}
              className="flex h-11 items-center gap-2 rounded-lg border border-line bg-base px-3 text-soft hover:text-ink"
            >
              <Search size={18} aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Find</span>
              <kbd className="hidden whitespace-nowrap rounded bg-raised px-1.5 py-0.5 text-[12px] text-quiet 2xl:block">
                Ctrl K
              </kbd>
            </button>
            {canWarn && (
              <Button
                look="stop"
                onClick={() => {
                  warnPublic()
                }}
                className="hidden whitespace-nowrap sm:inline-flex"
              >
                <Megaphone size={18} aria-hidden="true" />
                <span>
                  Warn<span className="sr-only xl:not-sr-only"> the public</span>
                </span>
              </Button>
            )}
            <AlarmButton alarm={alarm} ringing={ring.length > 0} />
            <Button look="bare" onClick={leave} title="Sign out" className="px-3">
              <LogOut size={18} aria-hidden="true" />
              <span className="sr-only 2xl:not-sr-only">Sign out</span>
            </Button>
          </div>
        </header>
        {ready ? (
          <Outlet />
        ) : (
          <main id="main-content" className="grid flex-1 place-items-center text-soft">
            <p role="status">Getting the latest reports…</p>
          </main>
        )}
        <Tabs waiting={waiting} place="bottom" />
      </div>
      {searching && (
        <Suspense>
          <SearchBox
            onClose={() => {
              setSearching(false)
            }}
            onSignOut={leave}
          />
        </Suspense>
      )}
      {warning && (
        <WarnDialog
          about={warning}
          onClose={() => {
            setWarning(null)
          }}
        />
      )}
    </OfficeContext.Provider>
  )
}
