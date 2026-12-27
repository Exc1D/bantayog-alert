import { useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  askAgency,
  closeIncident,
  confirmReal,
  joinReports,
  markNotReal,
  reopenIncident,
  takeOffMap,
  type NotRealReason,
} from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNames } from '../../data/useLook'
import { useNow } from '../../data/useNow'
import { kmBetween } from '@bantayog/shared-validators'
import {
  agencyCode,
  bestAgencies,
  DONE_STATUSES,
  isLifeAtRisk,
  isWorking,
  keepFirst,
  likelySame,
  placesToChoose,
  requestState,
  safeToJoin,
  worstOf,
  type Incident,
} from '../../lib/incidents'
import { alreadyOver, alreadyReal, CLOSED_ALREADY, NOT_REAL_ALREADY } from '../../lib/over'
import { ago, distance, peopleAtRisk, placeLine, typeName } from '../../lib/words'
import { Button, Dialog, DialogButtons, Select, TextArea, Tick } from '../../ui/ui'
import { usePaused } from '../../ui/usePaused'
import { useWindow } from '../../ui/useWindow'
import { PlaceNotSure } from './PlaceNotSure'

interface Props {
  incident: Incident
  onClose: () => void
}

function Options<T extends string>({
  name,
  options,
  value,
  onChange,
}: {
  name: string
  options: { value: T; label: string; hint?: string }[]
  value: T | undefined
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-soft">{name}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 ${option.value === value ? 'border-info bg-info/10' : 'border-line hover:bg-raised'}`}
        >
          <Tick
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => {
              onChange(option.value)
            }}
          />
          <span>
            <span className="block font-semibold">{option.label}</span>
            {option.hint && <span className="block text-[14px] text-soft">{option.hint}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  )
}

const NOT_REAL: { value: NotRealReason; label: string }[] = [
  { value: 'obviously_false', label: 'It did not happen' },
  { value: 'insufficient_detail', label: 'Too little detail, and the caller cannot be reached' },
  { value: 'test_submission', label: 'It was only a test' },
]

export function NotRealDialog({ incident, onClose }: Props) {
  const { around } = useLive()
  const names = useNames()
  const now = useNow()
  const [reason, setReason] = useState<NotRealReason>()
  const over = alreadyOver(incident) ?? alreadyReal(incident, around(incident.id), names, now)
  const { act, busy, isOver } = useWindow(onClose, over)
  if (isOver) return null
  return (
    <Dialog title="Mark this report as not real?" onClose={onClose}>
      <Options name="Why?" options={NOT_REAL} value={reason} onChange={setReason} />
      <p className="mt-3 text-[14px] text-warn">
        The citizen will see that the report was not confirmed. You can open it again.
      </p>
      <DialogButtons missing={!reason && 'Choose why first.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="stop"
          busy={busy}
          disabled={!reason}
          onClick={() => {
            if (!reason) return
            void act(
              () => markNotReal(incident.id, reason),
              'Marked as not real.',
              NOT_REAL_ALREADY,
            )
          }}
        >
          Mark as not real
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

const inWords = (one: Incident) =>
  [typeName(one.type), one.barangay, peopleAtRisk(one.lifeSafety)?.toLowerCase()]
    .filter(Boolean)
    .join(', ')

const SHOWN_OTHERS = 12
const DAY_MS = 24 * 60 * 60_000

const NOT_KNOWN = 'not-known'

/**
 * The second step, only when the callers mean different places: which pin does
 * the joined incident get? Nobody has to know. Then the place stays in doubt.
 */
function PlaceStep({
  keep,
  places,
  isDanger,
  busy,
  onJoin,
  onBack,
  onClose,
}: {
  keep: Incident
  places: Incident[]
  isDanger: boolean
  busy: boolean
  onJoin: (placeFrom?: string) => void
  onBack: () => void
  onClose: () => void
}) {
  const now = useNow(60_000)
  const [chosen, setChosen] = useState(NOT_KNOWN)
  const options = places.map((one) => {
    const { barangay, description, landmark, reportedAt } = one
    const said = description && `“${description}”`
    return {
      value: one.id,
      label: placeLine(one),
      hint: [
        one.id === keep.id && 'The place we have now',
        barangay && landmark && `Near: ${landmark}`,
        `Caller of ${ago(reportedAt, now)}${said ? `: ${said}` : ''}`,
      ]
        .filter(Boolean)
        .join(' · '),
    }
  })
  return (
    <Dialog
      title={isDanger ? 'Where are the people who need help?' : 'Where is it?'}
      onClose={onClose}
    >
      <Options
        name="The callers mean different places. The team goes where you say."
        options={[
          {
            value: NOT_KNOWN,
            label: 'We do not know yet',
            hint: 'It will say “Place not sure” until someone finds out.',
          },
          ...options,
        ]}
        value={chosen}
        onChange={setChosen}
      />
      <DialogButtons>
        <Button onClick={onBack}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          onClick={() => {
            onJoin(chosen === NOT_KNOWN ? undefined : chosen)
          }}
        >
          Join them
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/** Only between two pins that both show where the people are. */
const kmApart = (a: Incident, b: Incident) =>
  a.place && b.place && !a.doubt && !b.doubt ? kmBetween(a.place, b.place) : undefined

function SameTick({
  report,
  away,
  ticked,
  onToggle,
}: {
  report: Incident
  away: string
  ticked: boolean
  onToggle: () => void
}) {
  const id = useId()
  const now = useNow()
  const { description, doubt, landmark, reportedAt } = report
  return (
    <label
      htmlFor={id}
      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 ${ticked ? 'border-info bg-info/10' : 'border-line hover:bg-raised'}`}
    >
      <Tick type="checkbox" id={id} checked={ticked} onChange={onToggle} />
      <span className="min-w-0">
        <span className="block font-semibold">{inWords(report)}</span>
        {landmark && <span className="block text-[14px] font-semibold">Near: {landmark}</span>}
        {doubt && <PlaceNotSure />}
        <span className="block text-[14px] text-soft">
          {[away, ago(reportedAt, now), description && `“${description}”`]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
    </label>
  )
}

/** Nobody can say that two reports are the same before both are read completely. */
export function JoinDialog(props: Props) {
  const { incidents } = useLive()
  const { id, townId } = props.incident
  const waiting = incidents.some((one) => one.partial && (one.id === id || one.townId === townId))
  const mine = useWindow(props.onClose, alreadyOver(props.incident))
  // A report that arrives later must not take the ticks away.
  const [started, setStarted] = useState(!waiting)
  if (!waiting && !started) setStarted(true)
  if (mine.isOver) return null
  if (started) return <JoinForm {...props} {...mine} />
  return (
    <Dialog title="Which reports are the same?" onClose={props.onClose}>
      <p role="status" className="py-4 text-[17px]">
        Getting the details of these reports. You can join them when we know who is in danger.
      </p>
      <DialogButtons>
        <Button onClick={props.onClose}>Go back</Button>
      </DialogButtons>
    </Dialog>
  )
}

function JoinForm({
  incident,
  act,
  busy,
  onClose,
}: Props & Pick<ReturnType<typeof useWindow>, 'act' | 'busy'>) {
  const { incidents, teamsOn } = useLive()
  const navigate = useNavigate()
  const likely = likelySame(incident, incidents)
  const [ticked, setTicked] = useState(
    () => new Set(safeToJoin(incident, likely).map((other) => other.id)),
  )
  const all = incidents
    .filter(
      (other) => other.id !== incident.id && other.townId === incident.townId && !other.partial,
    )
    .map((other) => ({ other, km: kmApart(incident, other), likely: likely.includes(other) }))
  const measured = all
    .filter(({ km }) => km !== undefined)
    .sort((a, b) => Number(b.likely) - Number(a.likely) || (a.km ?? 0) - (b.km ?? 0))
    .slice(0, SHOWN_OTHERS)
  // Nothing says that these are close by. The same kind, around the same time, comes first.
  const unlike = ({ other }: { other: Incident }) =>
    Number(other.type !== incident.type) * DAY_MS + Math.abs(other.reportedAt - incident.reportedAt)
  const unmeasured = all
    .filter(({ km }) => km === undefined)
    .sort((a, b) => unlike(a) - unlike(b))
    .slice(0, SHOWN_OTHERS)
  const others = [...measured, ...unmeasured]
  const together = [
    incident,
    ...others.map(({ other }) => other).filter(({ id }) => ticked.has(id)),
  ]
  const tick = ({ other, km }: { other: Incident; km: number | undefined }) => (
    <SameTick
      key={other.id}
      report={other}
      away={km === undefined ? 'distance not known' : `${distance(km)} away`}
      ticked={ticked.has(other.id)}
      onToggle={() => {
        const next = new Set(ticked)
        if (!next.delete(other.id)) next.add(other.id)
        setTicked(next)
      }}
    />
  )
  const [keep, ...gone] = keepFirst(together, teamsOn)
  const alsoHasTeam = gone.find((one) => teamsOn(one.id).some(isWorking))
  const inDanger = gone.filter(isLifeAtRisk)
  const places = keep && !alsoHasTeam ? placesToChoose(keep, gone) : []
  const [askPlace, setAskPlace] = useState(false)
  const join = async (placeFrom?: string) => {
    if (!keep) return
    const ids = gone.map((one) => one.id)
    if (await act(() => joinReports(keep.id, ids, placeFrom), 'Joined into one incident.')) {
      void navigate(`/incidents/${keep.id}`)
    }
  }
  if (askPlace && keep && places.length > 0) {
    return (
      <PlaceStep
        keep={keep}
        places={places}
        isDanger={together.some(isLifeAtRisk)}
        busy={busy}
        onJoin={(placeFrom) => void join(placeFrom)}
        onBack={() => {
          setAskPlace(false)
        }}
        onClose={onClose}
      />
    )
  }
  return (
    <Dialog title="Which reports are the same?" onClose={onClose}>
      {others.length === 0 ? (
        <p className="text-soft">There is no other open report in this town.</p>
      ) : (
        <fieldset>
          <legend className="mb-2 text-soft">Tick every report about this same incident.</legend>
          <div className="max-h-[44dvh] space-y-2 overflow-y-auto">
            {measured.map(tick)}
            {unmeasured.length > 0 && (
              <p className="pt-2 font-semibold text-warn">
                We cannot tell how far these are. Ask the callers before you join.
              </p>
            )}
            {unmeasured.map(tick)}
          </div>
        </fieldset>
      )}
      <div aria-live="polite" className="mt-3 space-y-1 text-[15px]">
        {alsoHasTeam && (
          <p className="text-warn">
            Teams are already going to two of these. Untick one, or stop its team first.
          </p>
        )}
        {keep && gone.length > 0 && !alsoHasTeam && (
          <p>
            {gone.length + 1} reports become one:{' '}
            <strong>{inWords({ ...keep, ...worstOf(together) })}</strong>
          </p>
        )}
        {inDanger.map((one) => (
          <p key={one.id} className="font-semibold text-warn">
            {inWords(one)}: join only if these are the same people.
          </p>
        ))}
      </div>
      <p className="mt-2 text-[14px] text-soft">You can separate them again later.</p>
      <DialogButtons
        missing={gone.length === 0 && others.length > 0 && 'Tick at least one report.'}
      >
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={gone.length === 0 || alsoHasTeam !== undefined}
          onClick={() => {
            if (places.length > 0) setAskPlace(true)
            else void join()
          }}
        >
          {places.length > 0 ? 'Next: the place' : 'Join them'}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

export function AskAgencyDialog({ incident, onClose }: Props) {
  const { agencies, requests } = useLive()
  const now = useNow()
  // An agency that was asked, or that said yes, cannot be asked again.
  const asked = new Map(
    requests
      .filter((one) => one.incidentId === incident.id)
      .map((one) => [one.agencyId, requestState(one, now)] as const)
      .filter(([, state]) => state === 'pending' || state === 'accepted'),
  )
  const best = bestAgencies(incident.type)
  const rank = (id: string) => {
    const at = best.indexOf(agencyCode(agencies.get(id), id))
    return at === -1 ? best.length : at
  }
  const [chosen, setChosen] = useState<string>()
  const options = [...agencies.values()]
    .filter((one) => !one.id.includes('mdrrmo') && (one.id === chosen || !asked.has(one.id)))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name))
    .map((agency) => ({ value: agency.id, label: agency.name }))
  const [message, setMessage] = useState('')
  const agencyId = chosen ?? options[0]?.value
  // From here on only a person changes it, whoever else is asked meanwhile.
  if (!chosen && agencyId) setChosen(agencyId)
  const name = agencyId ? (agencies.get(agencyId)?.name ?? agencyId) : ''
  // Tried from here: when it turns out that it was asked, there is nothing left to do.
  const [tried, setTried] = useState<string>()
  const already = `${name} was already asked.`
  const over =
    alreadyOver(incident) ??
    (incident.status === 'resolved' ? 'The team already finished.' : null) ??
    (tried && asked.has(tried) ? already : null)
  const { act, busy, isOver } = useWindow(onClose, over)
  const answer = agencyId && !busy ? asked.get(agencyId) : undefined
  const short = agencyId ? agencyCode(agencies.get(agencyId), agencyId) : ''
  // An agency is only asked about something the town has confirmed.
  const check = incident.status === 'new' || incident.status === 'awaiting_verify'
  if (isOver) return null
  return (
    <Dialog title="Ask an agency to send its own team" onClose={onClose}>
      {options.length === 0 ? (
        <p role="status" className="text-soft">
          {agencies.size === 0
            ? 'Getting the agencies… They appear here as soon as the server answers.'
            : 'Every agency was already asked. Wait for their answer.'}
        </p>
      ) : (
        <div className="space-y-4">
          <Select label="Agency" value={agencyId ?? ''} onChange={setChosen} options={options} />
          <TextArea
            label="What do you need? (optional)"
            placeholder="One fire truck. The road from the plaza is open."
            maxLength={500}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value)
            }}
          />
          <p className="text-[14px] text-soft">
            They see the place and what happened, not the caller’s phone number. They choose who
            goes.
          </p>
        </div>
      )}
      <DialogButtons
        missing={
          answer &&
          `${short} ${answer === 'pending' ? 'was already asked. Wait for their answer' : 'already said yes'}, or choose another agency.`
        }
      >
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={!agencyId || answer !== undefined}
          onClick={() => {
            if (!agencyId) return
            setTried(agencyId)
            void act(
              async () => {
                await confirmReal(incident)
                await askAgency(incident.id, agencyId, message)
              },
              `Asked ${name}.`,
              already,
            )
          }}
        >
          {check ? `It is real. Ask ${short}` : `Ask ${short}`}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

export function CloseDialog({ incident, onClose }: Props) {
  const { around, teamsOn } = useLive()
  const names = useNames()
  const [note, setNote] = useState('')
  const { act, busy, isOver } = useWindow(onClose, alreadyOver(incident))
  const finished = incident.status === 'resolved'
  const working = teamsOn(incident.id).filter(isWorking)
  const ids = working.map(({ dispatchId }) => dispatchId)
  const [known] = useState(ids)
  // Closing stops them. Whoever was sent this very moment has to be seen first.
  const [paused] = usePaused(ids.join())
  const { sos } = around(incident.id)
  if (isOver) return null
  return (
    <Dialog title="Close this incident?" onClose={onClose}>
      <TextArea
        label={finished ? 'Note for the record (optional)' : 'Why is it over?'}
        placeholder={finished ? 'Fire out. Nobody hurt.' : 'Team called in: fire out, nobody hurt.'}
        maxLength={500}
        value={note}
        onChange={(e) => {
          setNote(e.target.value)
        }}
      />
      {sos.map((team) => (
        <p key={team.dispatchId} className="mt-3 font-semibold text-alarm">
          {names.team({ ...team, responderUid: team.sosByUid ?? team.responderUid })} pressed SOS
          and nobody has answered it. Closing does not end the SOS.
        </p>
      ))}
      {working.map((team) => (
        <p key={team.dispatchId} className="mt-3 font-semibold text-warn">
          {names.team(team)} {!known.includes(team.dispatchId) && 'was just sent and '}
          will be told to stop.
        </p>
      ))}
      <p className="mt-2 text-[14px] text-soft">You can open it again later.</p>
      <DialogButtons missing={!finished && note.trim() === '' && 'Write why it is over first.'}>
        <Button onClick={onClose}>Keep open</Button>
        <Button
          look="act"
          busy={busy}
          paused={paused}
          disabled={!finished && note.trim() === ''}
          onClick={() => {
            void act(() => closeIncident(incident.id, note), 'Closed.', CLOSED_ALREADY)
          }}
        >
          Close incident
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

export function ReopenDialog({ incident, onClose }: Props) {
  const [reason, setReason] = useState('')
  const [wasNotReal] = useState(incident.status !== 'closed')
  const already = 'It was already opened again.'
  const over = DONE_STATUSES.includes(incident.status) ? null : already
  const { act, busy, isOver } = useWindow(onClose, over)
  if (isOver) return null
  return (
    <Dialog title="Open this incident again?" onClose={onClose}>
      <TextArea
        label="Why?"
        placeholder={wasNotReal ? 'The caller rang back. It is real.' : 'The fire started again.'}
        maxLength={300}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value)
        }}
      />
      <DialogButtons missing={reason.trim() === '' && 'Write why first.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={reason.trim() === ''}
          onClick={() => {
            void act(
              () => reopenIncident(incident.id, reason.trim()),
              `Open again. ${wasNotReal ? 'It needs to be checked.' : 'It needs a team.'}`,
              already,
            )
          }}
        >
          Open again
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

export function OffMapDialog({ incident, onClose }: Props) {
  const already = 'It was already taken off the citizens’ map.'
  const over = incident.isPublic ? null : already
  const { act, busy, isOver } = useWindow(onClose, over)
  if (isOver) return null
  return (
    <Dialog title="Take this off the citizens’ map?" onClose={onClose}>
      <p className="text-soft">
        Your team keeps working on it. It cannot be put back on the citizens’ map.
      </p>
      <DialogButtons>
        <Button onClick={onClose}>Keep it on the map</Button>
        <Button
          look="stop"
          busy={busy}
          onClick={() => {
            void act(() => takeOffMap(incident.id), 'Citizens no longer see it.', already)
          }}
        >
          Take it off
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
