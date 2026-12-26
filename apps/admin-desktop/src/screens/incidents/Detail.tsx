import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Eye, Megaphone, Phone } from 'lucide-react'
import { takeOffMap } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import {
  loadHistory,
  useIncident,
  usePhotos,
  useTeamsSentTo,
  type HistoryLine,
} from '../../data/useIncident'
import { useReporterContact } from '../../hooks/useReporterContact'
import {
  alarmKeys,
  groupOf,
  likelySame,
  type Incident,
  type LifeSafety,
  type Team,
} from '../../lib/incidents'
import {
  ago,
  clock,
  peopleAtRisk,
  phoneNumber,
  placeLine,
  reportStatus,
  rescueDetails,
  teamStatus,
  typeName,
} from '../../lib/words'
import { Button, Dialog, DialogButtons, Empty, TypeIcon } from '../../ui/ui'
import { useAction } from '../../ui/Notices'
import { useWide } from '../../ui/useWide'
import { useOffice } from '../Shell'
import { CloseDialog, JoinDialog } from './dialogs'
import { NextStep } from './NextStep'
import { Teams } from './Teams'

const IncidentMap = lazy(() => import('./IncidentMap'))

const STEPS = ['Reported', 'Checked', 'Team sent', 'At the scene', 'Finished']

function stepOf(incident: Incident, teams: Team[]): number {
  const group = groupOf(incident, teams)
  if (group === 'check') return 0
  if (group === 'send') return 1
  if (group === 'moving') return teams.some((team) => team.status === 'on_scene') ? 3 : 2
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
  incident: Pick<Incident, 'type' | 'severity' | 'town' | 'barangay'>
  back: string
  when: string
}) {
  return (
    <div>
      <Link
        to="/incidents"
        className="-ml-1 mb-2 inline-flex min-h-11 items-center gap-1.5 font-semibold text-info"
      >
        <ArrowLeft size={18} aria-hidden="true" /> {back}
      </Link>
      <div className="flex items-start gap-3">
        <TypeIcon type={incident.type} severity={incident.severity} size={52} />
        <div className="min-w-0">
          <h1 className="text-[24px] font-bold leading-tight">{typeName(incident.type)}</h1>
          <p className="text-[17px]">{placeLine(incident)}</p>
          <p className="text-[14px] text-quiet">{when}</p>
        </div>
      </div>
    </div>
  )
}

function Reporter({ incidentId }: { incidentId: string }) {
  const phone = useReporterContact(incidentId)
  if (phone === undefined) return null
  if (phone === null) return <p className="text-[14px] text-quiet">The caller left no number.</p>
  return (
    <a
      href={`tel:${phone}`}
      className="tnum inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-raised px-4 font-semibold hover:bg-[#263043]"
    >
      <Phone size={18} aria-hidden="true" /> Call the citizen: {phoneNumber(phone)}
    </a>
  )
}

function Photos({ incidentId }: { incidentId: string }) {
  const { photos, failed } = usePhotos(incidentId)
  const [open, setOpen] = useState<string | null>(null)
  if (failed) return <p className="text-[14px] text-warn">The photos could not be loaded.</p>
  if (photos.length === 0) return null
  return (
    <>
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
    </>
  )
}

function History({ incident }: { incident: Incident }) {
  const [lines, setLines] = useState<HistoryLine[] | 'failed'>()
  return (
    <details
      className="rounded-xl border border-line bg-panel"
      onToggle={(e) => {
        if (!e.currentTarget.open) return
        loadHistory(incident.id).then(setLines, () => {
          setLines('failed')
        })
      }}
    >
      <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold">
        Everything that happened
      </summary>
      <div className="border-t border-line px-4 py-3 text-[14px]">
        {lines === undefined && <p className="text-soft">Loading…</p>}
        {lines === 'failed' && <p className="text-warn">It could not be loaded. Open it again.</p>}
        {Array.isArray(lines) && (
          <ol className="space-y-2">
            <li className="flex gap-3">
              <span className="tnum w-32 shrink-0 text-quiet">{clock(incident.reportedAt)}</span>
              Report received
            </li>
            {lines.map((line, i) => (
              <li key={`${String(line.at)}-${String(i)}`} className="flex gap-3">
                <span className="tnum w-32 shrink-0 text-quiet">{clock(line.at)}</span>
                {line.kind === 'report'
                  ? reportStatus(line.to)
                  : `Responder: ${teamStatus(line.to).toLowerCase()}`}
              </li>
            ))}
          </ol>
        )}
      </div>
    </details>
  )
}

function MapStatus({ incident }: { incident: Incident }) {
  const [asking, setAsking] = useState(false)
  const [busy, run] = useAction()
  if (!incident.isPublic) return null
  const close = () => {
    setAsking(false)
  }
  return (
    <>
      <Button
        onClick={() => {
          setAsking(true)
        }}
      >
        <Eye size={18} aria-hidden="true" /> Citizens can see this. Take it off their map
      </Button>
      {asking && (
        <Dialog title="Take this off the citizens’ map?" onClose={close}>
          <p className="text-soft">
            Your team keeps working on it. It cannot be put back on the citizens’ map.
          </p>
          <DialogButtons>
            <Button onClick={close}>Keep it on the map</Button>
            <Button
              look="stop"
              busy={busy}
              onClick={() => {
                void run(() => takeOffMap(incident.id), 'Citizens no longer see it.').then(close)
              }}
            >
              Take it off
            </Button>
          </DialogButtons>
        </Dialog>
      )}
    </>
  )
}

function SameIncidentHint({ incident }: { incident: Incident }) {
  const { incidents } = useLive()
  const now = useNow()
  const [joining, setJoining] = useState(false)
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
            {typeName(same.type).toLowerCase()} at {placeLine(same)}, reported{' '}
            {ago(same.reportedAt, now)}.
          </>
        )}
      </p>
      <Button
        onClick={() => {
          setJoining(true)
        }}
      >
        Compare and join
      </Button>
      {joining && (
        <JoinDialog
          incident={incident}
          onClose={() => {
            setJoining(false)
          }}
        />
      )}
    </div>
  )
}

export function DetailPane({
  children,
  ...attention
}: { children: ReactNode } & Pick<HTMLAttributes<HTMLElement>, 'onPointerDown' | 'onKeyDown'>) {
  return (
    <main id="main-content" className="min-h-0 min-w-0 flex-1 overflow-y-auto" {...attention}>
      <div className="mx-auto max-w-2xl space-y-4 px-4 pb-10 pt-3 sm:px-6">{children}</div>
    </main>
  )
}

export function InlineMap({
  incident,
}: {
  incident: Pick<Incident, 'id' | 'type' | 'severity' | 'town' | 'barangay' | 'place'>
}) {
  const wide = useWide(1280)
  if (wide || !incident.place) return null
  return (
    <div className="h-56 overflow-hidden rounded-xl border border-line">
      <Suspense>
        <IncidentMap pins={[incident]} selectedId={incident.id} />
      </Suspense>
    </div>
  )
}

/** Marks everything ringing for this incident as heard. */
function useAttention(incident: Incident | null | undefined) {
  const { scope, teamsOn } = useLive()
  const { markSeen } = useOffice()
  const id = incident?.id
  const keys = useRef<string[]>([])
  useEffect(() => {
    if (!incident || scope.level === 'agency') return
    keys.current = [
      incident.id,
      ...alarmKeys(incident, teamsOn(incident.id), Date.now(), scope.level),
    ]
  })
  const acknowledge = useCallback(() => {
    if (id) keys.current.forEach(markSeen)
  }, [id, markSeen])
  return { acknowledge, attention: { onPointerDown: acknowledge, onKeyDown: acknowledge } }
}

export function Detail({ id }: { id: string }) {
  const incident = useIncident(id)
  const teams = useTeamsSentTo(id)
  const now = useNow()
  const { warnPublic } = useOffice()
  const [closing, setClosing] = useState(false)
  // Opening it, or touching it, means a person is on it. Just leaving it open
  // on the screen does not, so a new problem still rings.
  const { acknowledge, attention } = useAttention(incident)
  useEffect(acknowledge, [acknowledge])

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

  const group = groupOf(incident, teams)
  return (
    <DetailPane {...attention}>
      <DetailHead
        incident={incident}
        back="All incidents"
        when={`Reported ${ago(incident.reportedAt, now)}, ${clock(incident.reportedAt)}`}
      />
      <Steps at={stepOf(incident, teams)} />
      <RiskBanner life={incident.lifeSafety} />
      <SameIncidentHint incident={incident} />
      <div className="space-y-3">
        <p className="whitespace-pre-wrap text-[17px]">
          {incident.description ? `“${incident.description}”` : 'The caller wrote nothing more.'}
        </p>
        <Reporter incidentId={id} />
        <Photos incidentId={id} />
      </div>
      <NextStep incident={incident} teams={teams} />
      <Teams teams={teams} incident={incident} />
      <InlineMap incident={incident} />
      {group !== 'done' && (
        <section aria-label="More actions" className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              warnPublic({ townId: incident.townId, incidentId: id })
            }}
          >
            <Megaphone size={18} aria-hidden="true" /> Warn the public about this
          </Button>
          <MapStatus incident={incident} />
          {group === 'moving' && (
            <Button
              onClick={() => {
                setClosing(true)
              }}
            >
              Close it now
            </Button>
          )}
        </section>
      )}
      <History incident={incident} />
      {closing && (
        <CloseDialog
          incident={incident}
          onClose={() => {
            setClosing(false)
          }}
        />
      )}
    </DetailPane>
  )
}
