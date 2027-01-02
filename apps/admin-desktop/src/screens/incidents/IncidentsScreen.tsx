import { Fragment, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { collection, limit, orderBy, query, where } from 'firebase/firestore'
import { Download, List, Map as MapIcon, PhoneIncoming } from 'lucide-react'
import { db } from '../../app/firebase'
import { useClosedRoads } from '../../data/useClosedRoads'
import { useLive } from '../../data/LiveData'
import { useMyTowns } from '../../data/useMyTowns'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useLook, useNames } from '../../data/useLook'
import { useNow } from '../../data/useNow'
import { useWhereabouts } from '../../data/useIncident'
import {
  canBeSent,
  byDanger,
  DONE_STATUSES,
  hasCamera,
  foldSame,
  isWorking,
  requestState,
  toIncident,
  type Incident,
} from '../../lib/incidents'
import { GROUPS, isSos, troubleKey } from '../../lib/troubles'
import { TOWNS } from '../../lib/scope'
import { saveFile, toSpreadsheet } from '../../lib/spreadsheet'
import { ago, clock, count, doneStatus, headline, teamNow } from '../../lib/words'
import { MapGuard } from '../../providers/ErrorBoundary'
import { Button, Select } from '../../ui/ui'
import { useWide } from '../../ui/useWide'
import { Nothing } from '../Nothing'
import { useOffice } from '../office'
import IncidentMap from './IncidentMap'
import { AgencyCases } from './AgencyCases'
import { CallDialog } from './CallDialog'
import { CitizenWords } from './CitizenWords'
import { Detail } from './Detail'
import { ListLayout } from './ListLayout'
import { Alike, QueueGroup, QueueItem } from './Queue'
import { LeaveNote, NotesForMe } from './ShiftNotes'
import { StillGoingLine, useStillGoing } from './StillGoing'
import { WriteToWaiting } from './WriteToWaiting'

const SHOWN_TEAMS = 2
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

/** What is being done, when nothing is wrong: "Ana Reyes: on the way". */
function useProgress(now: number) {
  const { around } = useLive()
  const names = useNames()
  return (incident: Incident): string | undefined => {
    const { teams, requests } = around(incident.id)
    const working = teams.filter(isWorking)
    if (working.length > SHOWN_TEAMS) {
      const each = working.map((team) => teamNow(team, now).toLowerCase())
      return `${count(working.length, 'team')}: ${each.join(', ')}`
    }
    if (working.length > 0) {
      return working
        .map((team) => `${names.team(team)}: ${teamNow(team, now).toLowerCase()}`)
        .join('. ')
    }
    const asked = requests.filter((request) => requestState(request, now) === 'pending')
    if (asked.length === 0) return undefined
    return `Asked ${asked.map((one) => names.agency(one.agencyId)).join(' and ')}, no answer yet`
  }
}

/** Words about something that is over stand among what is open. */
const alsoOver = (incident: Incident, problem: string | null) =>
  DONE_STATUSES.includes(incident.status)
    ? [doneStatus(incident.status), problem].filter(Boolean).join('. ')
    : problem

function OpenList({ townId, selectedId }: { townId: string | undefined; selectedId?: string }) {
  const { incidents, writtenAfter, teamsOn } = useLive()
  const { isSeen } = useOffice()
  const now = useNow()
  const look = useLook(now)
  const names = useNames()
  const progress = useProgress(now)
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set())
  const { some: shown, buttons } = useStillGoing(
    [...incidents, ...writtenAfter].filter((incident) => !townId || incident.townId === townId),
  )
  if (shown.length === 0) {
    return (
      <div className="mb-5">
        <Nothing title="No open incidents.">
          New reports appear here and this computer rings.
        </Nothing>
      </div>
    )
  }
  // Nobody has opened what they wrote. It may be worse than what the report says.
  const isUnheard = (incident: Incident) =>
    incident.citizen !== undefined &&
    !isSeen(troubleKey(incident.id, { kind: 'citizen', at: incident.citizen.since }))
  const looked = shown
    .map((incident) => ({ incident, look: look(incident) }))
    .sort(
      (a, b) =>
        // Our own person in danger comes before everything, as on the bar.
        Number(isSos(b.look)) - Number(isSos(a.look)) ||
        byDanger(a.incident, b.incident, isUnheard),
    )
  const groups = GROUPS.map((group) => {
    const rows = looked
      .filter((one) => one.look.group === group.id)
      .map(({ incident, look: { troubles, overdue } }) => ({
        incident,
        problem: headline(troubles, names) ?? (overdue ? 'Still not checked' : null),
      }))
    const card = ({ incident, problem }: (typeof rows)[number]) => (
      <QueueItem
        key={incident.id}
        selected={incident.id === selectedId}
        row={{
          ...incident,
          when: ago(incident.reportedAt, now),
          problem: alsoOver(incident, problem),
          unread: group.id === 'check' && !isSeen(incident.id),
          note: progress(incident),
          says: incident.stillGoing && <StillGoingLine incident={incident} />,
          words: incident.citizen && <CitizenWords incident={incident} atMost={3} />,
          hasCamera: teamsOn(incident.id).some(hasCamera),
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
  return (
    <>
      {buttons}
      {groups}
    </>
  )
}

function DoneList({ townId, selectedId }: { townId: string | undefined; selectedId?: string }) {
  const { incidents, line } = useLive()
  const now = useNow(60_000)
  const { items, ready, failed } = useLiveQuery(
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
    (id, data) => toIncident(id, data),
  )
  const newest = useMemo(
    () =>
      items
        .filter((incident) => DONE_STATUSES.includes(incident.status))
        .sort((a, b) => b.changedAt - a.changedAt)
        .slice(0, SHOWN_DONE),
    [items],
  )
  if (!ready) {
    return (
      <p role="status" className="text-center text-soft">
        {failed || line.down ? 'The finished incidents cannot be read right now.' : 'Loading…'}
      </p>
    )
  }
  if (newest.length === 0) return <Nothing title="Nothing finished yet." />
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
      <QueueGroup title="Finished" hint="The last one finished is first." count={newest.length}>
        {newest.map((incident) => (
          <QueueItem
            key={incident.id}
            selected={incident.id === selectedId}
            row={{
              ...incident,
              when: ago(incident.reportedAt, now),
              note: `${doneStatus(incident.status)}, ${clock(incident.changedAt)}`,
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
  const free = responders.filter((r) => canBeSent(r) && r.townId === nearTown)
  const places = useWhereabouts([...going, ...free.map((r) => r.uid)], Math.floor(now / 60_000))
  const people = [...(places ?? [])].map(([uid, place]) => ({
    uid,
    place,
    name: responder(uid)?.name ?? 'Responder',
    going: going.has(uid),
  }))
  const myTowns = useMyTowns()
  const roads = useClosedRoads(townId ? [townId] : myTowns)
  return (
    <MapGuard>
      <IncidentMap
        pins={pins}
        people={people}
        roads={roads}
        selectedId={selectedId}
        townId={townId}
        onPick={(id) => void navigate(`/incidents/${id}`)}
      />
    </MapGuard>
  )
}

function ListOrMap({
  mapOnly,
  onChange,
}: {
  mapOnly: boolean
  onChange: (mapOnly: boolean) => void
}) {
  return (
    <div className="flex gap-2 border-b border-line p-2">
      {[
        { label: 'List', Icon: List, map: false },
        { label: 'Map', Icon: MapIcon, map: true },
      ].map(({ label, Icon, map }) => (
        <Button
          key={label}
          look={map === mapOnly ? 'plain' : 'bare'}
          aria-pressed={map === mapOnly}
          className="flex-1"
          onClick={() => {
            onChange(map)
          }}
        >
          <Icon size={18} aria-hidden="true" /> {label}
        </Button>
      ))}
    </div>
  )
}

function TownFilter({
  townId,
  onChange,
}: {
  townId: string | undefined
  onChange: (townId: string) => void
}) {
  return (
    <div className="mb-4">
      <Select
        label="Town"
        hideLabel
        value={townId ?? ''}
        onChange={onChange}
        options={[
          { value: '', label: 'All 12 towns' },
          ...TOWNS.map((town) => ({ value: town.id, label: town.label })),
        ]}
      />
    </div>
  )
}

function Lists({ townId, selectedId }: { townId: string | undefined; selectedId?: string }) {
  const [done, setDone] = useState(false)
  const List = done ? DoneList : OpenList
  return (
    <>
      <List townId={townId} {...(selectedId && { selectedId })} />
      <Button
        look="bare"
        className="w-full"
        onClick={() => {
          setDone(!done)
        }}
      >
        {done ? 'Back to open incidents' : 'Show finished incidents'}
      </Button>
    </>
  )
}

/** What fits: everything on a wide screen, one thing at a time on a phone. */
function useRoom(open: boolean, mapOnly: boolean) {
  const desktop = useWide(1024)
  const wide = useWide(1280)
  return {
    choose: !desktop && !open,
    list: desktop || (!open && !mapOnly),
    map: wide || (!open && (desktop || mapOnly)),
  }
}

function StaffIncidents() {
  const { id } = useParams()
  const { scope } = useLive()
  const [townId, setTownId] = useTownFilter()
  const [mapOnly, setMapOnly] = useState(false)
  const [isCalling, setCalling] = useState(false)
  const room = useRoom(id !== undefined, mapOnly)
  const shown = { townId, ...(id && { selectedId: id }) }
  return (
    <>
      <ListLayout
        top={room.choose && <ListOrMap mapOnly={mapOnly} onChange={setMapOnly} />}
        list={
          room.list && (
            <>
              {scope.level === 'province' && <TownFilter townId={townId} onChange={setTownId} />}
              <div className="mb-4 flex gap-2">
                <Button
                  className="flex-1"
                  onClick={() => {
                    setCalling(true)
                  }}
                >
                  <PhoneIncoming size={18} className="shrink-0" aria-hidden="true" /> Write down a
                  call
                </Button>
                <WriteToWaiting key={townId} townId={townId} />
              </div>
              <NotesForMe />
              <Lists {...shown} />
              <LeaveNote />
            </>
          )
        }
        map={room.map && <OverviewMap {...shown} />}
        detail={id && <Detail key={id} id={id} />}
      />
      {isCalling && (
        <CallDialog
          onClose={() => {
            setCalling(false)
          }}
        />
      )}
    </>
  )
}

export default function IncidentsScreen() {
  const { scope } = useLive()
  return scope.level === 'agency' ? <AgencyCases /> : <StaffIncidents />
}
