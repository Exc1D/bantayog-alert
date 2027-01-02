import { useId, useState, type ReactNode } from 'react'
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
import { kmBetween, PROVINCE_NEEDS } from '@bantayog/shared-validators'
import {
  agencyCode,
  DONE_STATUSES,
  isLifeAtRisk,
  isWorking,
  keepFirst,
  likelySame,
  placesToChoose,
  requestState,
  rightAgencies,
  safeToJoin,
  stageOf,
  worstOf,
  type Incident,
} from '../../lib/incidents'
import { alreadyOver, alreadyReal, CLOSED_ALREADY, NOT_REAL_ALREADY } from '../../lib/over'
import { helpNeeded } from '../../lib/help-needed'
import { needOf, needsIn, troublesWith } from '../../lib/troubles'
import { ago, distance, peopleAtRisk, placeLine, typeName } from '../../lib/words'
import { Options } from '../../ui/Options'
import { Button, Dialog, DialogButtons, Select, TextArea, Tick } from '../../ui/ui'
import { usePaused } from '../../ui/usePaused'
import { useWindow } from '../../ui/useWindow'
import { NobodyThere } from './AgencyLine'
import { UnreadWords } from './CitizenWords'
import { PlaceNotSure } from './PlaceNotSure'

interface Props {
  incident: Incident
  onClose: () => void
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
      <UnreadWords incident={incident} />
      <Options name="Why?" options={NOT_REAL} value={reason} onChange={setReason} />
      <p className="mt-3 text-[14px] text-warn">
        The citizen sees that you could not confirm it, and can still write to you. You can open it
        again.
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

interface Other {
  other: Incident
  km: number | undefined
}

/** Every other open report of the town: those we can measure, then those we cannot. */
function othersInTown(incident: Incident, incidents: Incident[], likely: Incident[]) {
  const all = incidents
    .filter(
      (other) => other.id !== incident.id && other.townId === incident.townId && !other.partial,
    )
    .map((other) => ({ other, km: kmApart(incident, other), likely: likely.includes(other) }))
  // Nothing says that these are close by. The same kind, around the same time, comes first.
  const unlike = ({ other }: Other) =>
    Number(other.type !== incident.type) * DAY_MS + Math.abs(other.reportedAt - incident.reportedAt)
  return {
    measured: all
      .filter(({ km }) => km !== undefined)
      .sort((a, b) => Number(b.likely) - Number(a.likely) || (a.km ?? 0) - (b.km ?? 0))
      .slice(0, SHOWN_OTHERS),
    unmeasured: all
      .filter(({ km }) => km === undefined)
      .sort((a, b) => unlike(a) - unlike(b))
      .slice(0, SHOWN_OTHERS),
  }
}

/** What joining these will do, said before it is done. */
function JoinPreview({
  keep,
  gone,
  alsoHasTeam,
}: {
  keep: Incident | undefined
  gone: Incident[]
  alsoHasTeam: boolean
}) {
  return (
    <div aria-live="polite" className="mt-3 space-y-1 text-[15px]">
      {alsoHasTeam && (
        <p className="text-warn">
          Teams are already going to two of these. Untick one, or stop its team first.
        </p>
      )}
      {keep && gone.length > 0 && !alsoHasTeam && (
        <p>
          {gone.length + 1} reports become one:{' '}
          <strong>{inWords({ ...keep, ...worstOf([keep, ...gone]) })}</strong>
        </p>
      )}
      {gone.filter(isLifeAtRisk).map((one) => (
        <p key={one.id} className="font-semibold text-warn">
          {inWords(one)}: join only if these are the same people.
        </p>
      ))}
    </div>
  )
}

function OthersToTick({
  measured,
  unmeasured,
  tick,
}: ReturnType<typeof othersInTown> & { tick: (one: Other) => ReactNode }) {
  if (measured.length + unmeasured.length === 0) {
    return <p className="text-soft">There is no other open report in this town.</p>
  }
  return (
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
  )
}

function toggled(ids: Set<string>, id: string): Set<string> {
  const next = new Set(ids)
  if (!next.delete(id)) next.add(id)
  return next
}

/** Empty when everyone means the same place, or when these cannot be joined. */
const placesToAsk = (keep: Incident | undefined, gone: Incident[], alsoHasTeam: boolean) =>
  keep && !alsoHasTeam ? placesToChoose(keep, gone) : []

const awayWords = (km: number | undefined) =>
  km === undefined ? 'distance not known' : `${distance(km)} away`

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
  const { measured, unmeasured } = othersInTown(incident, incidents, likely)
  const others = [...measured, ...unmeasured]
  const together = [
    incident,
    ...others.map(({ other }) => other).filter(({ id }) => ticked.has(id)),
  ]
  const tick = ({ other, km }: Other) => (
    <SameTick
      key={other.id}
      report={other}
      away={awayWords(km)}
      ticked={ticked.has(other.id)}
      onToggle={() => {
        setTicked(toggled(ticked, other.id))
      }}
    />
  )
  const [keep, ...gone] = keepFirst(together, teamsOn)
  const alsoHasTeam = gone.some((one) => teamsOn(one.id).some(isWorking))
  const isNoneTicked = gone.length === 0
  const places = placesToAsk(keep, gone, alsoHasTeam)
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
      <OthersToTick measured={measured} unmeasured={unmeasured} tick={tick} />
      <JoinPreview keep={keep} gone={gone} alsoHasTeam={alsoHasTeam} />
      <p className="mt-2 text-[14px] text-soft">You can separate them again later.</p>
      <DialogButtons missing={isNoneTicked && others.length > 0 && 'Tick at least one report.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={isNoneTicked || alsoHasTeam}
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

/** Agencies that were asked, or that said yes, cannot be asked again. */
function useAsked(incident: Incident) {
  const { requests } = useLive()
  const now = useNow()
  return new Map(
    requests
      .filter((one) => one.incidentId === incident.id)
      .map((one) => [one.agencyId, requestState(one, now)] as const)
      .filter(([, state]) => state === 'pending' || state === 'accepted'),
  )
}

/** The agencies that can be asked, the best first. */
function agencyOptions(
  best: string[],
  agencies: ReturnType<typeof useLive>['agencies'],
  canAsk: (id: string) => boolean,
) {
  const rank = (id: string) => {
    const at = best.indexOf(agencyCode(agencies.get(id), id))
    return at === -1 ? best.length : at
  }
  return [...agencies.values()]
    .filter(({ id }) => !id.includes('mdrrmo') && canAsk(id))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name))
    .map((agency) => ({ value: agency.id, label: agency.name }))
}

/** Empty when nobody is known to bring what a team asked for. Then a person chooses. */
function firstToAsk(
  options: ReturnType<typeof agencyOptions>,
  best: string[],
  agencies: ReturnType<typeof useLive>['agencies'],
  need: string | undefined,
): string | undefined {
  const [first] = options
  if (!first || need === undefined) return first?.value
  return best.includes(agencyCode(agencies.get(first.value), first.value)) ? first.value : ''
}

function whyNotAsk(short: string, answer: string | undefined) {
  if (!short) return 'Choose an agency.'
  if (!answer) return undefined
  const said =
    answer === 'pending' ? 'was already asked. Wait for their answer' : 'already said yes'
  return `${short} ${said}, or choose another agency.`
}

export function AskAgencyDialog(props: Props) {
  const { agencies, around } = useLive()
  const asked = useAsked(props.incident)
  const troubles = troublesWith(around(props.incident.id), useNow())
  const need = needOf(troubles)
  const best = rightAgencies(props.incident.type, need)
  const [chosen, setChosen] = useState<string>()
  const options = agencyOptions(best, agencies, (id) => id === chosen || !asked.has(id))
  const first = firstToAsk(options, best, agencies, need)
  // From here on only a person changes it, whoever else is asked meanwhile.
  if (chosen === undefined && first !== undefined) setChosen(first)
  const agencyId = chosen ?? first
  if (agencyId !== undefined) {
    const all =
      agencyId === '' ? [{ value: '', label: 'Choose who can bring it…' }, ...options] : options
    return (
      <AskForm
        {...props}
        agencyId={agencyId}
        asked={asked}
        needs={needsIn(troubles).filter(Boolean).join(', ')}
        choice={
          <>
            <Select label="Agency" value={agencyId} onChange={setChosen} options={all} />
            <NobodyThere agencyId={agencyId} />
          </>
        }
      />
    )
  }
  return (
    <NobodyToAsk {...props}>
      {agencies.size === 0
        ? 'Getting the agencies… They appear here as soon as the server answers.'
        : 'Every agency was already asked. Wait for their answer.'}
    </NobodyToAsk>
  )
}

export const isUnchecked = ({ status }: Incident) =>
  status === 'new' || status === 'awaiting_verify'
const ASK_TITLE = 'Ask an agency to send its own team'
export const overForAgencies = (incident: Incident) =>
  alreadyOver(incident) ?? (incident.status === 'resolved' ? 'The team already finished.' : null)

function NobodyToAsk({ incident, onClose, children }: Props & { children: ReactNode }) {
  const { isOver } = useWindow(onClose, overForAgencies(incident))
  if (isOver) return null
  return (
    <Dialog title={ASK_TITLE} onClose={onClose}>
      <p role="status" className="text-soft">
        {children}
      </p>
      <DialogButtons>
        <Button onClick={onClose}>Go back</Button>
        <Button look="act" disabled>
          Ask
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function askLabel(incident: Incident, short: string) {
  const ask = `Ask ${short || 'an agency'}`
  return isUnchecked(incident) ? `It is real. ${ask}` : ask
}

/** The long name and the short one. Both are empty while nobody is chosen. */
function useAgencyNames(id: string) {
  const agency = useLive().agencies.get(id)
  if (!agency) return { name: id, short: id }
  return { name: agency.name, short: agencyCode(agency, id) }
}

function AskForm({
  incident,
  onClose,
  agencyId,
  asked,
  needs,
  choice,
}: Props & {
  agencyId: string
  asked: ReturnType<typeof useAsked>
  /** What a team there asked for. The agency has to read it. */
  needs: string
  choice: ReactNode
}) {
  const { name, short } = useAgencyNames(agencyId)
  const [message, setMessage] = useState(needs && `Needed: ${needs}`)
  // Tried from here: when it turns out that it was asked, there is nothing left to do.
  const [tried, setTried] = useState<string>()
  const already = `${name} was already asked.`
  const isAsked = tried !== undefined && asked.has(tried)
  const { act, busy, isOver } = useWindow(
    onClose,
    overForAgencies(incident) ?? (isAsked ? already : null),
  )
  const answer = busy ? undefined : asked.get(agencyId)
  if (isOver) return null
  const ask = () => {
    setTried(agencyId)
    void act(
      async () => {
        // An agency is only asked about something the town has confirmed.
        await confirmReal(incident)
        await askAgency(incident.id, agencyId, message)
      },
      `Asked ${name}.`,
      already,
    )
  }
  return (
    <Dialog title={ASK_TITLE} onClose={onClose}>
      <div className="space-y-4">
        {choice}
        <TextArea
          label={needs ? 'What do you need?' : 'What do you need? (optional)'}
          placeholder="One fire truck. The road from the plaza is open."
          maxLength={500}
          value={message}
          onChange={(e) => {
            setMessage(e.target.value)
          }}
        />
        <p className="text-[14px] text-soft">
          They see the place and what happened, not the caller’s phone number. They choose who goes.
        </p>
      </div>
      <DialogButtons missing={whyNotAsk(short, answer)}>
        <Button onClick={onClose}>Go back</Button>
        <Button look="act" busy={busy} disabled={!short || answer !== undefined} onClick={ask}>
          {askLabel(incident, short)}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/** A radio call sent them, so nothing here can stop them. */
function ProvinceOnTheWay({ provinceAsks = [] }: Pick<Incident, 'provinceAsks'>) {
  return provinceAsks
    .filter((ask) => ask.answer === 'helps' && !ask.withdrawnAt)
    .map(({ at, need }) => (
      <p key={at} className="mt-3 font-semibold text-warn">
        The province is helping with {PROVINCE_NEEDS[need]}. Call them, so that nobody keeps
        driving.
      </p>
    ))
}

export function CloseDialog({ incident, onClose }: Props) {
  const { around, teamsOn, scope } = useLive()
  const names = useNames()
  const [written, setNote] = useState<string | null>(null)
  // They said so themselves, for as long as it is true. The office can write something else.
  const theirs = helpNeeded(incident) === 'over' ? 'The people there say they need no help.' : ''
  const note = written ?? theirs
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
      <UnreadWords incident={incident} />
      {stageOf(incident, working) === 'check' && (
        <p className="mb-3">This also says that the report was real.</p>
      )}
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
      {scope.level === 'town' && <ProvinceOnTheWay {...incident} />}
      <p className="mt-2 text-[14px] text-soft">You can open it again later.</p>
      <DialogButtons missing={!finished && note.trim() === '' && 'Write why it is over first.'}>
        <Button onClick={onClose}>Keep open</Button>
        <Button
          look="act"
          busy={busy}
          paused={paused}
          disabled={!finished && note.trim() === ''}
          onClick={() => {
            void act(
              async () => {
                await confirmReal(incident)
                await closeIncident(incident.id, note)
              },
              'Closed.',
              CLOSED_ALREADY,
            )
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
