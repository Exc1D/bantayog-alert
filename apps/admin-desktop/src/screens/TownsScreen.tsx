import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { useLive } from '../data/LiveData'
import { useNames, useWatch } from '../data/useLook'
import { useNow } from '../data/useNow'
import { openWork, toTowns, type Town } from '../lib/towns'
import { AT_DESK_MS } from '../lib/troubles'
import { ago, count, headline, peopleAtRisk, placeLine, typeName } from '../lib/words'
import { PlaceNotSure } from './incidents/PlaceNotSure'
import { Page } from '../ui/ui'
import { CallTown } from './CallTown'
import { Readiness } from './Readiness'
import { LeaveNote, NotesForMe } from './incidents/ShiftNotes'

type Desk = { here: boolean; text: string } | null

/** Whether someone in the town has this app open. Null until the server has answered. */
function useDesk(now: number): (townId: string) => Desk {
  const { townsSeen } = useLive()
  return (townId) => {
    if (!townsSeen) return null
    const seen = townsSeen[townId]
    if (seen === undefined) return { here: false, text: 'No admin has opened this app yet' }
    return now - seen < AT_DESK_MS
      ? { here: true, text: 'Admin here now' }
      : { here: false, text: `Admin last seen ${ago(seen, now)}` }
  }
}

const isBehind = (town: Town) => town.stuck.length > 0

function Numbers({ town }: { town: Town }) {
  const { stale } = useLive()
  const cells = [
    { label: 'To check', n: town.check },
    { label: 'Need a team', n: town.send },
    { label: 'Waiting for an answer', n: town.waiting },
    { label: 'Team working', n: town.working },
    { label: 'Ready people', n: town.ready, low: town.ready === 0 },
  ]
  return (
    <dl className="grid w-full grid-cols-3 gap-x-2 gap-y-3 text-center md:w-auto md:flex-1 md:grid-cols-5">
      {cells.map(({ label, n, low }) => (
        <div key={label} className="flex flex-col-reverse justify-end">
          <dt className="text-[13px] leading-tight text-quiet">{label}</dt>
          <dd
            className={`tnum text-[22px] font-bold leading-tight ${low && !stale ? 'text-warn' : n === 0 ? 'text-quiet' : 'text-ink'}`}
          >
            {/* Without a line a zero would be a promise. */}
            {stale && n === 0 ? '–' : n}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function statusLine(town: Town, stale: boolean): string {
  if (isBehind(town)) return `${count(town.stuck.length, 'incident needs', 'incidents need')} help`
  if (stale) return 'We cannot see this town right now'
  if (openWork(town) === 0) return 'Nothing open'
  return town.deciding > 0
    ? `${count(town.deciding, 'problem')}, the town is deciding`
    : `${count(openWork(town), 'open incident')}, all in time`
}

function StuckList({ town }: { town: Town }) {
  const names = useNames()
  return (
    <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
      {town.stuck.slice(0, 3).map(({ incident, look }) => {
        const risk = peopleAtRisk(incident.lifeSafety)
        return (
          <li key={incident.id}>
            <Link
              to={`/incidents/${incident.id}`}
              className="flex min-h-11 flex-wrap items-center gap-x-2 rounded-lg px-2 hover:bg-raised"
            >
              <AlertTriangle size={16} className="text-warn" aria-hidden="true" />
              <span className="font-semibold text-warn">
                {headline(look.troubles, names) ?? 'Still not checked'}
              </span>
              <span>
                {typeName(incident.type)}, {placeLine(incident)}
              </span>
              {incident.partial && <span className="text-soft">Getting the details…</span>}
              {risk && <span className="font-bold text-alarm">{risk}</span>}
              {incident.doubt && <PlaceNotSure />}
            </Link>
          </li>
        )
      })}
      {town.stuck.length > 3 && (
        <li>
          <Link
            to={`/incidents?town=${town.id}`}
            className="inline-flex min-h-11 items-center px-2 font-semibold text-info underline"
          >
            See all {town.stuck.length}
          </Link>
        </li>
      )}
    </ul>
  )
}

function DeskLine({ desk, alone }: { desk: Desk; alone: boolean }) {
  if (!desk) return null
  return (
    <p className={`text-[14px] ${alone ? 'font-semibold text-warn' : 'text-quiet'}`}>
      {desk.text}
      {alone && '. Call them'}
    </p>
  )
}

function TownRow({ town, desk }: { town: Town; desk: Desk }) {
  const { stale } = useLive()
  const behind = isBehind(town)
  // An empty desk only matters where there is work on it.
  const alone = desk !== null && !desk.here && openWork(town) > 0
  return (
    <li
      className={`rounded-xl border bg-panel p-4 ${behind || alone ? 'border-warn' : 'border-line'}`}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="min-w-0 basis-52">
          <Link
            to={`/incidents?town=${town.id}`}
            className="text-[18px] font-bold underline decoration-line underline-offset-4 hover:decoration-info"
          >
            {town.label}
          </Link>
          <p className={`text-[14px] font-semibold ${behind ? 'text-warn' : 'text-quiet'}`}>
            {statusLine(town, stale)}
          </p>
          <DeskLine desk={desk} alone={alone} />
        </div>
        <Numbers town={town} />
        <div className="flex sm:w-60 sm:justify-end">
          <CallTown townId={town.id} label={town.label} />
        </div>
      </div>
      {behind && <StuckList town={town} />}
    </li>
  )
}

/** Never says that all is well when nobody is there to say so. */
function title(
  behind: Town[],
  alone: Town[],
  deciding: number,
  stale: boolean,
): { title: string; hint: string } {
  const [first] = behind
  const [empty] = alone
  if (first) {
    return {
      title:
        behind.length === 1
          ? `${first.label} needs help`
          : `${String(behind.length)} towns need help`,
      hint: 'Call the town, or open the incident and send someone yourself.',
    }
  }
  if (stale) {
    return {
      title: 'We cannot see the towns right now',
      hint: 'Below is what we knew before. Call the towns to be sure.',
    }
  }
  if (empty) {
    return {
      title:
        alone.length === 1
          ? `Nobody is watching ${empty.label}`
          : `Nobody is watching ${String(alone.length)} towns with open incidents`,
      hint: 'There is open work and no admin has the app open. Call them.',
    }
  }
  if (deciding > 0) {
    return {
      title: 'The towns are deciding',
      hint: `${count(deciding, 'incident has', 'incidents have')} a new problem. You are told if the town does not act within 5 minutes.`,
    }
  }
  return {
    title: 'No town is behind',
    hint: 'No incident is waiting too long. Open a town to see its incidents.',
  }
}

/** The province's first question: which town needs me? */
export default function TownsScreen() {
  const { incidents, teams, responders, around, stale } = useLive()
  const now = useNow()
  const deskOf = useDesk(now)
  const watch = useWatch(now)
  const towns = useMemo(
    () => toTowns({ incidents, teams, responders }, around, watch),
    [incidents, teams, responders, around, watch],
  )
  const alone = towns.filter((town) => openWork(town) > 0 && deskOf(town.id)?.here === false)
  const rows = [
    ...towns.filter(isBehind),
    ...alone.filter((town) => !isBehind(town)),
    ...towns.filter((town) => !isBehind(town) && !alone.includes(town)),
  ]
  const deciding = towns.reduce((sum, town) => sum + town.deciding, 0)
  return (
    <Page {...title(towns.filter(isBehind), alone, deciding, stale)}>
      <NotesForMe />
      <ul className="space-y-3">
        {rows.map((town) => (
          <TownRow key={town.id} town={town} desk={deskOf(town.id)} />
        ))}
      </ul>
      <Readiness />
      <LeaveNote />
    </Page>
  )
}
