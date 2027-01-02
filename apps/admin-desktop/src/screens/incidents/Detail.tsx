import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Ban, Eye, MapPin, Megaphone, PencilLine } from 'lucide-react'
import { useClosedRoads } from '../../data/useClosedRoads'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { useIncident, usePhotos, useTeamsSentTo } from '../../data/useIncident'
import { useLook, useWatch } from '../../data/useLook'
import {
  DONE_STATUSES,
  likelySame,
  stageOf,
  type Incident,
  type LifeSafety,
  type Place,
  type Team,
  type What,
} from '../../lib/incidents'
import { alarmKeys } from '../../lib/troubles'
import {
  ago,
  clock,
  peopleAtRisk,
  placeLine,
  rescueDetails,
  typeName,
  whereLine,
} from '../../lib/words'
import { MapGuard } from '../../providers/ErrorBoundary'
import { Button, DangerWord, Dialog, Empty, Getting, TypeIcon } from '../../ui/ui'
import { useWide } from '../../ui/useWide'
import { CallTown } from '../CallTown'
import { useOffice, useSeeSos } from '../office'
import { RoadDialog } from '../public/Roads'
import { AskNearby, EyesNearby } from './AskNearby'
import { CitizenTalk } from './CitizenTalk'
import { GoingLine } from './GoingLine'
import IncidentMap from './IncidentMap'
import { IncidentWindow, type Ask, type Question } from './IncidentWindow'
import { History } from './History'
import { Joined } from './Joined'
import { NextStep } from './NextStep'
import { PlaceDoubt } from './PlaceDoubt'
import { Reporter } from './Reporter'
import { Teams } from './Teams'

const STEPS = ['Reported', 'Checked', 'Team sent', 'At the scene', 'Finished']

function stepOf(incident: Incident, teams: Team[]): number {
  const stage = stageOf(incident, teams)
  if (stage === 'check') return 0
  if (stage === 'send') return 1
  if (stage === 'moving') return teams.some((team) => team.status === 'on_scene') ? 3 : 2
  return 4
}

function Steps({ at }: { at: number }) {
  return (
    <ol className="flex gap-1.5" aria-label={`Step ${String(at + 1)} of 5: ${STEPS[at] ?? ''}`}>
      {STEPS.map((step, i) => (
        <li key={step} className="min-w-0 flex-1" aria-hidden="true">
          <span className={`block h-1.5 rounded-full ${i <= at ? 'bg-info' : 'bg-line'}`} />
          <span
            className={`mt-1 block whitespace-nowrap text-[13px] ${i === at ? 'font-bold text-ink' : 'text-quiet'} ${i === at ? '' : 'hidden sm:block'}`}
          >
            {step}
          </span>
        </li>
      ))}
    </ol>
  )
}

export function RiskBanner({ life }: { life: LifeSafety | undefined }) {
  const risk = peopleAtRisk(life)
  const details = rescueDetails(life)
  if (!risk && details.length === 0) return null
  return (
    <section
      aria-label="People at risk"
      className={`rounded-xl px-4 py-3 ${risk ? 'bg-stop text-white' : 'border border-line bg-raised'}`}
    >
      {risk && <p className="text-[20px] font-bold leading-tight">{risk}</p>}
      {details.length > 0 && <p className="mt-0.5 text-[15px]">{details.join(' · ')}</p>}
    </section>
  )
}

export function DetailHead({
  incident,
  back,
  when,
}: {
  incident: What
  back: string
  when: string
}) {
  // Whoever works without a mouse lands on the incident, not back at the top.
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div>
      <Link
        to="/incidents"
        className="-ml-1 mb-2 inline-flex min-h-11 items-center gap-1.5 font-semibold text-info"
      >
        <ArrowLeft size={18} aria-hidden="true" /> {back}
      </Link>
      <div className="flex items-start gap-3">
        <TypeIcon
          type={incident.type}
          severity={incident.severity}
          partial={incident.partial ?? false}
          size={52}
        />
        <div className="min-w-0">
          <h1
            ref={title}
            tabIndex={-1}
            className="rounded text-[24px] font-bold leading-tight outline-none"
          >
            {typeName(incident.type)}
          </h1>
          <p className="text-[17px]">{placeLine({ ...incident, landmark: undefined })}</p>
          {incident.landmark && (
            <p className="text-[17px] font-semibold">Near: {incident.landmark}</p>
          )}
          <p className="text-[14px] text-quiet">
            <DangerWord severity={incident.severity} partial={incident.partial ?? false} /> · {when}
          </p>
        </div>
      </div>
    </div>
  )
}

function Photos({ incidentId }: { incidentId: string }) {
  const { value: photos = [], failing, refused } = usePhotos(incidentId)
  const [open, setOpen] = useState<string | null>(null)
  if (failing) return <Getting>Getting the photos, if there are any…</Getting>
  if (refused) {
    return (
      <p className="text-[14px] text-warn">
        There may be photos, but this account cannot open the photos of this town. Ask the town.
      </p>
    )
  }
  if (photos.length === 0) return null
  return (
    <section aria-label="Photos from the caller">
      <h2 className="mb-2 text-[17px] font-bold">Photos from the caller</h2>
      <div className="flex gap-2 overflow-x-auto">
        {photos.map((photo, i) => (
          <button
            key={photo.uploadId}
            type="button"
            onClick={() => {
              setOpen(photo.url)
            }}
            className="shrink-0 overflow-hidden rounded-lg border border-line"
          >
            <img
              src={photo.url}
              alt={`Sent by the caller, ${String(i + 1)} of ${String(photos.length)}`}
              className="h-28 w-40 object-cover"
            />
          </button>
        ))}
      </div>
      {open && (
        <Dialog
          title="Photo from the caller"
          onClose={() => {
            setOpen(null)
          }}
        >
          <img src={open} alt="Sent by the caller, full size" className="w-full rounded-lg" />
        </Dialog>
      )}
    </section>
  )
}

function SameIncidentHint({ incident, onJoin }: { incident: Incident; onJoin: () => void }) {
  const { incidents } = useLive()
  const now = useNow()
  const alike = likelySame(incident, incidents)
  const same = alike[0]
  if (!same || (incident.status !== 'new' && incident.status !== 'awaiting_verify')) return null
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warn/50 bg-warn/10 px-4 py-3">
      <p className="min-w-0 flex-1 text-[15px]">
        {alike.length > 1 ? (
          <>
            <span className="font-bold text-warn">
              {alike.length} other reports may be the same
            </span>
            : {typeName(same.type).toLowerCase()} within 500 m.
          </>
        ) : (
          <>
            <span className="font-bold text-warn">This may be the same incident</span> as the{' '}
            {typeName(same.type).toLowerCase()} {whereLine(same)}, reported{' '}
            {ago(same.reportedAt, now)}.
          </>
        )}
      </p>
      <Button onClick={onJoin}>Compare and join</Button>
    </div>
  )
}

export function DetailPane({
  children,
  ...attention
}: { children: ReactNode } & Pick<HTMLAttributes<HTMLElement>, 'onPointerDown' | 'onKeyDown'>) {
  return (
    <main
      id="main-content"
      className="relative min-h-0 min-w-0 flex-1 overflow-y-auto"
      {...attention}
    >
      <div className="mx-auto max-w-2xl space-y-4 px-4 pb-10 pt-3 sm:px-6">{children}</div>
    </main>
  )
}

export function InlineMap({ incident }: { incident: What & { id: string; townId: string } }) {
  const wide = useWide(1280)
  const isShown = !wide && incident.place !== undefined
  const roads = useClosedRoads(isShown ? [incident.townId] : [])
  if (!isShown) return null
  return (
    <div className="h-56 overflow-hidden rounded-xl border border-line">
      <MapGuard>
        <IncidentMap pins={[incident]} roads={roads} selectedId={incident.id} />
      </MapGuard>
    </div>
  )
}

/** Marks everything ringing for this incident as heard. */
function useAttention(incident: Incident | null | undefined) {
  const { scope } = useLive()
  const now = useNow()
  const look = useLook(now)
  const watch = useWatch(now)
  const { markSeen } = useOffice()
  const seeSos = useSeeSos(incident?.id)
  const id = incident?.id
  const keys = useRef<string[]>([])
  useEffect(() => {
    if (!incident || scope.level === 'agency') return
    keys.current = [incident.id, ...alarmKeys(incident, look(incident), watch)]
  })
  const acknowledge = useCallback(() => {
    if (id) keys.current.forEach(markSeen)
    seeSos()
  }, [id, markSeen, seeSos])
  return { acknowledge, attention: { onPointerDown: acknowledge, onKeyDown: acknowledge } }
}

/** The caller or the team says that nobody gets through: then others should not drive there. */
function CloseRoadHere({ townId, place }: { townId: string; place: Place }) {
  const [isOpen, setIsOpen] = useState(false)
  const roads = useClosedRoads(isOpen ? [townId] : [])
  const close = useCallback(() => {
    setIsOpen(false)
  }, [])
  return (
    <>
      <Button
        onClick={() => {
          setIsOpen(true)
        }}
      >
        <Ban size={18} aria-hidden="true" /> Mark a closed road here
      </Button>
      {isOpen && <RoadDialog {...{ townId, roads }} start={place} onClose={close} />}
    </>
  )
}

function MoreActions({ incident, teams, ask }: { incident: Incident; teams: Team[]; ask: Ask }) {
  const { warnPublic } = useOffice()
  const stage = stageOf(incident, teams)
  if (stage === 'done') return null
  return (
    <section aria-label="More actions" className="flex flex-wrap gap-2">
      <Button
        onClick={() => {
          warnPublic({ townId: incident.townId, incidentId: incident.id })
        }}
      >
        <Megaphone size={18} aria-hidden="true" /> Warn the public about this
      </Button>
      {!incident.doubt && !incident.partial && (
        <Button onClick={ask('place')}>
          <MapPin size={18} aria-hidden="true" /> Move the pin
        </Button>
      )}
      {!incident.partial && (
        <Button onClick={ask('facts')}>
          <PencilLine size={18} aria-hidden="true" /> Correct what it is
        </Button>
      )}
      {incident.isPublic && (
        <Button onClick={ask('offMap')}>
          <Eye size={18} aria-hidden="true" /> Citizens can see this. Take it off their map
        </Button>
      )}
      {incident.place && !incident.doubt && (
        <CloseRoadHere townId={incident.townId} place={incident.place} />
      )}
      {stage === 'moving' && <Button onClick={ask('close')}>Close it now</Button>}
    </section>
  )
}

const canCorrect = ({ partial, status }: Incident) => !partial && !DONE_STATUSES.includes(status)

/** Words nobody has read may change everything below them. */
function UnreadTalk({ incident, ask }: { incident: Incident; ask: Ask }) {
  if (!incident.citizen) return null
  return (
    <CitizenTalk incident={incident} onCorrect={canCorrect(incident) ? ask('facts') : undefined} />
  )
}

const ReadTalk = ({ incident }: { incident: Incident }) =>
  incident.citizen ? null : <CitizenTalk incident={incident} />

export function Detail({ id }: { id: string }) {
  const { scope } = useLive()
  const incident = useIncident(id)
  const teams = useTeamsSentTo(id)
  const now = useNow()
  // Opening it, or touching it, means a person is on it. Just leaving it open
  // on the screen does not, so a new problem still rings.
  const { acknowledge, attention } = useAttention(incident)
  useEffect(acknowledge, [acknowledge])
  const [asking, setAsking] = useState<Question | null>(null)
  const ask: Ask = (what) => () => {
    setAsking(what)
  }
  const close = useCallback(() => {
    setAsking(null)
  }, [])

  if (incident === undefined) {
    return (
      <DetailPane>
        <p role="status" className="pt-10 text-center text-soft">
          Opening…
        </p>
      </DetailPane>
    )
  }
  if (incident === null) {
    return (
      <DetailPane>
        <Empty title="This incident cannot be opened.">
          It may belong to another town.{' '}
          <Link to="/incidents" className="font-semibold text-info underline">
            Back to incidents
          </Link>
        </Empty>
      </DetailPane>
    )
  }

  return (
    <DetailPane {...attention}>
      <DetailHead
        incident={incident}
        back="All incidents"
        when={`Reported ${ago(incident.reportedAt, now)}, ${clock(incident.reportedAt)}`}
      />
      <div className="space-y-2">
        <Steps at={stepOf(incident, teams)} />
        <GoingLine teams={teams} />
      </div>
      <UnreadTalk incident={incident} ask={ask} />
      {incident.partial && (
        <p role="status" className="rounded-xl border border-warn/50 bg-warn/10 px-4 py-3">
          <strong className="text-warn">Getting the details…</strong> We do not know yet if people
          are trapped or hurt, or if the place is sure.
        </p>
      )}
      <RiskBanner life={incident.lifeSafety} />
      <PlaceDoubt incident={incident} onSet={ask('place')} />
      <SameIncidentHint incident={incident} onJoin={ask('join')} />
      <div className="space-y-3">
        <p className="whitespace-pre-wrap text-[17px]">
          {incident.description ? `“${incident.description}”` : 'The caller wrote nothing more.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Reporter incidentId={id} />
          {!DONE_STATUSES.includes(incident.status) && <AskNearby incident={incident} />}
          {scope.level === 'province' && (
            <CallTown townId={incident.townId} label={incident.town} />
          )}
        </div>
        <ReadTalk incident={incident} />
        <Photos incidentId={id} />
      </div>
      <NextStep incident={incident} teams={teams} ask={ask} />
      <Teams teams={teams} incident={incident} />
      <EyesNearby incidentId={id} />
      <Joined incident={incident} />
      <InlineMap incident={incident} />
      <MoreActions incident={incident} teams={teams} ask={ask} />
      <History incidentId={id} canChange={!DONE_STATUSES.includes(incident.status)} />
      {asking && <IncidentWindow what={asking} incident={incident} onClose={close} />}
    </DetailPane>
  )
}
