import { Fragment, lazy, Suspense, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { collection, limit, orderBy, query, where } from 'firebase/firestore'
import { Download, List, Map as MapIcon } from 'lucide-react'
import { db } from '../../app/firebase'
import { useLive } from '../../data/LiveData'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useNow } from '../../data/useNow'
import { useWhereabouts } from '../../data/useIncident'
import {
  byDanger,
  DONE_STATUSES,
  foldSame,
  groupOf,
  GROUPS,
  isWorking,
  problemWith,
  toIncident,
  type Incident,
} from '../../lib/incidents'
import { TOWNS } from '../../lib/scope'
import { saveFile, toSpreadsheet } from '../../lib/spreadsheet'
import { ago, count, doneStatus, teamStatus } from '../../lib/words'
import { Button, Empty, Select } from '../../ui/ui'
import { useWide } from '../../ui/useWide'
import { useOffice } from '../Shell'
import { AgencyCases } from './AgencyCases'
import { Detail } from './Detail'
import { Alike, QueueGroup, QueueItem } from './Queue'

const IncidentMap = lazy(() => import('./IncidentMap'))

const SHOWN_DONE = 50
const READ_DONE = 300

function useTownFilter(): [string | undefined, (townId: string) => void] {
  const { scope } = useLive()
  const [params, setParams] = useSearchParams()
  if (scope.level === 'town') return [scope.townId, () => undefined]
  return [
    params.get('town') ?? undefined,
    (townId) => {
      setParams(townId ? { town: townId } : {}, { replace: true })
    },
  ]
}

/** "Ana Reyes on the way", or "2 teams: on the way, at the scene". */
function useTeamLine() {
  const { teamsOn, responder } = useLive()
  return (incident: Incident): string => {
    const working = teamsOn(incident.id).filter(isWorking)
    const [only] = working
    if (working.length === 1 && only) {
      const name = responder(only.responderUid)?.name ?? 'Team'
      return `${name}: ${teamStatus(only.status).toLowerCase()}`
    }
    return `${count(working.length, 'team')}: ${working.map((team) => teamStatus(team.status).toLowerCase()).join(', ')}`
  }
}

function OpenList({ townId, selectedId }: { townId: string | undefined; selectedId?: string }) {
  const { incidents, teamsOn } = useLive()
  const { isSeen } = useOffice()
  const now = useNow()
  const teamLine = useTeamLine()
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  const shown = incidents.filter((incident) => !townId || incident.townId === townId)
  if (shown.length === 0) {
    return (
      <div className="mb-5">
        <Empty title="No open incidents.">New reports appear here and this computer rings.</Empty>
      </div>
    )
  }
  return GROUPS.map((group) => {
    const rows = shown
      .filter((incident) => groupOf(incident, teamsOn(incident.id)) === group.id)
      .map((incident) => ({
        incident,
        problem: problemWith(incident, teamsOn(incident.id), now),
      }))
      // Anything stuck comes before anything that is merely new.
      .sort(
        (a, b) =>
          Number(group.id === 'moving') *
            (Number(Boolean(b.problem)) - Number(Boolean(a.problem))) ||
          byDanger(a.incident, b.incident),
      )
    const card = ({ incident, problem }: (typeof rows)[number]) => (
      <QueueItem
        key={incident.id}
        selected={incident.id === selectedId}
        row={{
          ...incident,
          when: ago(incident.reportedAt, now),
          problem,
          unread: group.id === 'check' && !isSeen(incident.id),
          ...(group.id === 'moving' && { note: teamLine(incident) }),
        }}
      />
    )
    const byId = new Map(rows.map((row) => [row.incident.id, row]))
    const cards = (incidents: Incident[]) =>
      incidents.flatMap(({ id }) => byId.get(id) ?? []).map(card)
    return (
      <QueueGroup key={group.id} title={group.title} hint={group.hint} count={rows.length}>
        {group.id !== 'check'
          ? rows.map(card)
          : foldSame(rows.map((row) => row.incident)).map(({ first, same }) => {
              const open = unfolded.has(first.id) || same.some(({ id }) => id === selectedId)
              return (
                <Fragment key={first.id}>
                  {cards([first])}
                  {same.length > 0 && (
                    <Alike
                      count={same.length}
                      open={open}
                      onToggle={() => {
                        const next = new Set(unfolded)
                        if (!next.delete(first.id)) next.add(first.id)
                        setUnfolded(next)
                      }}
                    />
                  )}
                  {open && cards(same)}
                </Fragment>
              )
            })}
      </QueueGroup>
    )
  })
}

function DoneList({ townId, selectedId }: { townId: string | undefined; selectedId?: string }) {
  const { incidents } = useLive()
  const now = useNow(60_000)
  const { items, ready } = useLiveQuery(
    `done:${townId ?? 'all'}`,
    () =>
      query(
        collection(db, 'reports'),
        // Newest first needs an index that only exists for the whole province.
        ...(townId
          ? [where('municipalityId', '==', townId), where('status', 'in', DONE_STATUSES)]
          : [orderBy('submittedAt', 'desc')]),
        limit(READ_DONE),
      ),
    toIncident,
  )
  const newest = useMemo(
    () =>
      items
        .filter((incident) => DONE_STATUSES.includes(incident.status))
        .sort((a, b) => b.reportedAt - a.reportedAt)
        .slice(0, SHOWN_DONE),
    [items],
  )
  if (!ready) return <p className="text-center text-soft">Loading…</p>
  if (newest.length === 0) return <Empty title="Nothing finished yet." />
  const save = () => {
    const done = items.filter((incident) => DONE_STATUSES.includes(incident.status))
    const open = incidents.filter((incident) => !townId || incident.townId === townId)
    const all = [...open, ...done].sort((a, b) => b.reportedAt - a.reportedAt)
    saveFile(`incidents-${new Date().toLocaleDateString('en-CA')}.csv`, toSpreadsheet(all))
  }
  return (
    <>
      <Button className="mb-4 w-full" onClick={save}>
        <Download size={18} aria-hidden="true" /> Save open and finished as a spreadsheet
      </Button>
      <QueueGroup title="Finished" hint="Newest first." count={newest.length}>
        {newest.map((incident) => (
          <QueueItem
            key={incident.id}
            selected={incident.id === selectedId}
            row={{
              ...incident,
              when: ago(incident.reportedAt, now),
              note: doneStatus(incident.status),
            }}
          />
        ))}
        {townId && items.length === READ_DONE && (
          <li className="px-1 text-[13px] text-quiet">
            This town has more than {READ_DONE} finished incidents. Some are not in this list.
          </li>
        )}
      </QueueGroup>
    </>
  )
}

function OverviewMap({ townId, selectedId }: { townId: string | undefined; selectedId?: string }) {
  const { incidents, teams, responders, responder } = useLive()
  const navigate = useNavigate()
  const now = useNow(60_000)
  const pins = incidents.filter((incident) => !townId || incident.townId === townId)
  const going = new Set(teams.filter(isWorking).map((team) => team.responderUid))
  // With an incident open, the map also answers "who is near?"
  const nearTown = incidents.find((incident) => incident.id === selectedId)?.townId
  const free = responders.filter(
    (r) => r.active && r.availability === 'available' && r.townId === nearTown,
  )
  const places = useWhereabouts([...going, ...free.map((r) => r.uid)], Math.floor(now / 60_000))
  const people = [...places].map(([uid, place]) => ({
    uid,
    place,
    name: responder(uid)?.name ?? 'Responder',
    going: going.has(uid),
  }))
  return (
    <Suspense>
      <IncidentMap
        pins={pins}
        people={people}
        selectedId={selectedId}
        townId={townId}
        onPick={(id) => void navigate(`/incidents/${id}`)}
      />
    </Suspense>
  )
}

function StaffIncidents() {
  const { id } = useParams()
  const { scope } = useLive()
  const [townId, setTownId] = useTownFilter()
  const [done, setDone] = useState(false)
  const [mapOnly, setMapOnly] = useState(false)
  const desktop = useWide(1024)
  const wide = useWide(1280)
  const selected = id !== undefined && { selectedId: id }
  const showList = desktop || (!id && !mapOnly)
  const showMap = wide || (!id && (desktop || mapOnly))

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      {!desktop && !id && (
        <div className="flex gap-2 border-b border-line p-2">
          {[
            { label: 'List', Icon: List, on: !mapOnly, map: false },
            { label: 'Map', Icon: MapIcon, on: mapOnly, map: true },
          ].map(({ label, Icon, on, map }) => (
            <Button
              key={label}
              look={on ? 'plain' : 'bare'}
              aria-pressed={on}
              className="flex-1"
              onClick={() => {
                setMapOnly(map)
              }}
            >
              <Icon size={18} aria-hidden="true" /> {label}
            </Button>
          ))}
        </div>
      )}
      {showList && (
        <aside
          aria-label="Incidents"
          className="min-h-0 w-full flex-1 overflow-y-auto border-r border-line p-4 lg:w-[380px] lg:flex-none"
        >
          {scope.level === 'province' && (
            <div className="mb-4">
              <Select
                label="Town"
                hideLabel
                value={townId ?? ''}
                onChange={setTownId}
                options={[
                  { value: '', label: 'All 12 towns' },
                  ...TOWNS.map((town) => ({ value: town.id, label: town.label })),
                ]}
              />
            </div>
          )}
          {done ? (
            <DoneList townId={townId} {...selected} />
          ) : (
            <OpenList townId={townId} {...selected} />
          )}
          <Button
            look="bare"
            className="w-full"
            onClick={() => {
              setDone(!done)
            }}
          >
            {done ? 'Back to open incidents' : 'Show finished incidents'}
          </Button>
        </aside>
      )}
      {id && <Detail key={id} id={id} />}
      {showMap && (
        <section aria-label="Map" className="min-h-0 min-w-0 flex-1 border-l border-line">
          <OverviewMap townId={townId} {...selected} />
        </section>
      )}
    </div>
  )
}

export default function IncidentsScreen() {
  const { scope } = useLive()
  return scope.level === 'agency' ? <AgencyCases /> : <StaffIncidents />
}
