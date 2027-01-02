import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { BellOff, BellRing, LogOut, Megaphone, Search, WifiOff } from 'lucide-react'
import { useAuth } from '@bantayog/shared-ui'
import { answerSos } from '../data/actions'
import { useAlarm } from '../data/useAlarm'
import { useFlagged } from '../data/useCommunity'
import { useHeard } from '../data/useHeard'
import { useLive } from '../data/LiveData'
import { useNow } from '../data/useNow'
import { useSeen } from '../data/useSeen'
import { useWaiting } from '../data/useWaiting'
import type { Team } from '../lib/incidents'
import { callingForHelp } from '../lib/roll-call'
import { townName } from '../lib/scope'
import { clockTime, countdown } from '../lib/words'
import { WindowGuard } from '../providers/ErrorBoundary'
import { Button } from '../ui/ui'
import { NoticeBar, useNotices } from '../ui/Notices'
import { NAV, OfficeContext, type Office } from './office'
import { SosBar, TroubleBar } from './Bars'
import { NotLoaded } from './NotLoaded'
import { HelpBar } from './rollcall/HelpBar'
import SearchBox from './SearchBox'
import { SecondStepBar } from './SecondStep'
import { WarnDialog } from './WarnDialog'

/** On a phone held sideways a big picture needs the room. The alarm bars stay. */
const LOW_AND_BIG = '[@media(max-height:500px)]:group-has-[[data-big]]/shell:hidden'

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
          <span className="xl:hidden">Sound</span>
          <span className="hidden xl:inline">Turn on sound</span>
        </span>
      </Button>
    )
  }
  if (quiet) {
    return (
      <Button
        onClick={alarm.turnOn}
        title="Anything new still rings once. Press to turn the sound back on."
      >
        <BellOff size={18} aria-hidden="true" /> Quiet {countdown(alarm.quietUntil, now)}
      </Button>
    )
  }
  return (
    <Button
      look={ringing ? 'plain' : 'bare'}
      onClick={alarm.quietForAWhile}
      title="Quiet for 10 minutes. Anything new still rings once."
      className="whitespace-nowrap px-3"
    >
      <BellRing size={18} className={ringing ? 'text-alarm' : ''} aria-hidden="true" />
      <span className={ringing ? '' : 'sr-only'}>
        Quiet<span className="lg:max-xl:sr-only"> 10 min</span>
      </span>
    </Button>
  )
}

/** How many things on a tab need somebody. Red is urgent, amber can wait a little. */
interface Marks {
  waiting: number
  flagged: number
  /** Of our own, and nobody here has reached them yet. */
  needHelp: number
}

const MARK: Record<string, { of: keyof Marks; words: string; tone: string }> = {
  '/incidents': { of: 'waiting', words: 'waiting', tone: 'bg-stop text-white' },
  '/responders': { of: 'needHelp', words: 'need help', tone: 'bg-stop text-white' },
  '/public': { of: 'flagged', words: 'posts flagged by citizens', tone: 'bg-warn text-base' },
}

function Mark({ to, marks, place }: { to: string; marks: Marks; place: 'top' | 'bottom' }) {
  const mark = MARK[to]
  const n = mark ? marks[mark.of] : 0
  if (!mark || n === 0) return null
  return (
    <span
      className={`tnum grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[12px] font-bold ${mark.tone} ${place === 'bottom' ? 'absolute left-1/2 top-1.5 ml-2' : ''}`}
    >
      {n}
      <span className="sr-only"> {mark.words}</span>
    </span>
  )
}

function Tabs({ marks, place }: { marks: Marks; place: 'top' | 'bottom' }) {
  const { scope } = useLive()
  return (
    <nav
      aria-label="Main"
      className={
        place === 'top'
          ? 'hidden h-full items-stretch gap-1 lg:flex'
          : `${LOW_AND_BIG} flex shrink-0 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden`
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
          <Mark to={to} marks={marks} place={place} />
        </NavLink>
      ))}
    </nav>
  )
}

/** Ctrl K, or Command K on a Mac. */
function useFindKey(search: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        search()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [search])
}

function NoLineBar() {
  const { stale, ready, line } = useLive()
  if (!stale || !ready) return null
  return (
    <p
      role="status"
      className="flex items-center justify-center gap-2 bg-warn px-4 py-2 text-center font-semibold text-black"
    >
      <WifiOff size={18} className="shrink-0" aria-hidden="true" />
      <span>
        No connection. This may be old
        {line.down && <> (last update {clockTime(line.heardAt)})</>}. Use radio or phone until it is
        back.
      </span>
    </p>
  )
}

function TopBar({
  alarm,
  ringing,
  marks,
  onFind,
  onWarn,
  onLeave,
}: {
  alarm: ReturnType<typeof useAlarm>
  ringing: boolean
  marks: Marks
  onFind: () => void
  onWarn: () => void
  onLeave: () => void
}) {
  const { scope } = useLive()
  const { name, level } = useOfficeName()
  return (
    <header
      className={`${LOW_AND_BIG} flex h-16 shrink-0 items-center gap-3 border-b border-line bg-panel px-4 xl:gap-5`}
    >
      <div className="min-w-0 leading-tight lg:min-w-fit">
        <p className="truncate text-[16px] font-bold">{name}</p>
        <p className="truncate text-[13px] text-quiet">{level}</p>
      </div>
      <Tabs marks={marks} place="top" />
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <button
          type="button"
          onClick={onFind}
          className="flex h-11 items-center gap-2 rounded-lg border border-line bg-base px-3 text-soft hover:text-ink"
        >
          <Search size={18} aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Find</span>
          <kbd className="hidden whitespace-nowrap rounded bg-raised px-1.5 py-0.5 text-[12px] text-quiet 2xl:block">
            Ctrl K
          </kbd>
        </button>
        {scope.level !== 'agency' && (
          <Button look="stop" onClick={onWarn} className="hidden whitespace-nowrap sm:inline-flex">
            <Megaphone size={18} aria-hidden="true" />
            <span>
              Warn<span className="sr-only xl:not-sr-only"> the public</span>
            </span>
          </Button>
        )}
        <AlarmButton alarm={alarm} ringing={ringing} />
        <Button look="bare" onClick={onLeave} title="Sign out" className="px-3">
          <LogOut size={18} aria-hidden="true" />
          <span className="sr-only 2xl:not-sr-only">Sign out</span>
        </Button>
      </div>
    </header>
  )
}

function FindWindow({ onClose, onLeave }: { onClose: () => void; onLeave: () => void }) {
  const notices = useNotices()
  return (
    <WindowGuard
      onBroken={() => {
        onClose()
        notices.failed('Find stopped working. Everything else still works.')
      }}
    >
      <SearchBox onClose={onClose} onSignOut={onLeave} />
    </WindowGuard>
  )
}

interface About {
  townId?: string
  incidentId?: string
}

function WarnWindow({ about, onClose }: { about: About; onClose: () => void }) {
  const notices = useNotices()
  return (
    <WindowGuard
      onBroken={() => {
        onClose()
        notices.failed(
          'The warning window stopped working. Look at Public info to see if your warning went out.',
        )
      }}
    >
      <WarnDialog about={about} onClose={onClose} />
    </WindowGuard>
  )
}

function useWaitingTitle(waiting: number) {
  useEffect(() => {
    document.title = `${waiting > 0 ? `(${String(waiting)}) ` : ''}Bantayog Command`
  }, [waiting])
}

/** The two windows that can open from any page. */
function useWindows() {
  const [searching, setSearching] = useState(false)
  const [warning, setWarning] = useState<About | null>(null)
  const search = useCallback(() => {
    setSearching(true)
  }, [])
  const stopSearch = useCallback(() => {
    setSearching(false)
  }, [])
  const warnPublic = useCallback<Office['warnPublic']>((about) => {
    setWarning(about ?? {})
  }, [])
  const stopWarning = useCallback(() => {
    setWarning(null)
  }, [])
  return { searching, search, stopSearch, warning, warnPublic, stopWarning }
}

/** What waits here, and rings until someone has looked at it. */
function useRinging() {
  const { line } = useLive()
  const { isSeen, markSeen } = useSeen()
  const { waiting, keys, arrivals } = useWaiting()
  const ring = keys.filter((key) => !isSeen(key))
  // A line that dies rings once. After that the bar says it.
  const lost = line.down ? [`no-line:${String(line.heardAt)}`] : []
  const alarm = useAlarm(ring, [...arrivals, ...lost])
  return { waiting, alarm, isRinging: ring.length > 0, isSeen, markSeen }
}

/** Once for each press. The server ignores it when another desk was first. */
function useSosSeen() {
  const told = useRef(new Set<string>())
  return useCallback((teams: Team[]) => {
    for (const team of teams) {
      const press = `${team.dispatchId}:${String(team.sosAt)}`
      if (team.sosSeen || told.current.has(press)) continue
      told.current.add(press)
      answerSos(team, 'seen').catch((err: unknown) => {
        // The next touch tries again.
        told.current.delete(press)
        console.warn('[sos] could not tell them that it was seen', err)
      })
    }
  }, [])
}

export function Shell() {
  const { signOut } = useAuth()
  const { ready, responders } = useLive()
  const notices = useNotices()
  const { waiting, alarm, isRinging, isSeen, markSeen } = useRinging()
  const { searching, search, stopSearch, warning, warnPublic, stopWarning } = useWindows()
  useWaitingTitle(waiting)
  const marks = {
    ...{ waiting, flagged: useFlagged().length },
    needHelp: callingForHelp(responders).length,
  }
  useHeard()
  useFindKey(search)
  const seeSos = useSosSeen()

  const office = useMemo(
    () => ({ warnPublic, markSeen, isSeen, seeSos }),
    [warnPublic, markSeen, isSeen, seeSos],
  )
  const leave = useCallback(() => {
    // The next person at this computer must not find the call that was being written.
    sessionStorage.clear()
    signOut().catch(notices.failed)
  }, [signOut, notices])

  return (
    <OfficeContext.Provider value={office}>
      <div className="group/shell flex h-dvh flex-col overflow-clip">
        <SosBar />
        <HelpBar />
        <NoLineBar />
        <TopBar
          alarm={alarm}
          ringing={isRinging}
          marks={marks}
          onFind={search}
          onWarn={() => {
            warnPublic()
          }}
          onLeave={leave}
        />
        <TroubleBar />
        <SecondStepBar />
        {/* A big picture fills this, and never covers the bars above it. What is behind it
            is really gone, so the keyboard cannot end up on a button that nobody sees. */}
        <div className="flex min-h-0 flex-1 flex-col has-[[data-big]]:invisible has-[[data-big]]:[contain:layout]">
          {ready ? <Outlet /> : <NotLoaded />}
        </div>
        <NoticeBar />
        <Tabs marks={marks} place="bottom" />
      </div>
      {searching && <FindWindow onClose={stopSearch} onLeave={leave} />}
      {warning && <WarnWindow about={warning} onClose={stopWarning} />}
    </OfficeContext.Provider>
  )
}
