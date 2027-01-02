import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  HandHelping,
  Landmark,
  Siren,
  XCircle,
} from 'lucide-react'
import {
  confirmReal,
  markHandled,
  openAgain,
  separateReport,
  takeBackRequest,
} from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNames } from '../../data/useLook'
import { useNow } from '../../data/useNow'
import {
  fellThrough,
  isLate,
  isWaitingForAnswer,
  isWorking,
  requestState,
  type HelpRequest,
  type Incident,
  type Stage,
  type Team,
} from '../../lib/incidents'
import {
  isAfterEnd,
  isNews,
  lookAt,
  lostTeams,
  needOf,
  type Look,
  type Trouble,
} from '../../lib/troubles'
import {
  ANSWER_UNKNOWN,
  countdown,
  doneStatus,
  helpTitle,
  teamSentence,
  troubleText,
} from '../../lib/words'
import { Button, Tag, TextArea, Tick, type Tone } from '../../ui/ui'
import { useAction } from '../../ui/Notices'
import { CallAgency, NobodyThere } from './AgencyLine'
import { CallResponder, CallSilent } from './CallResponder'
import { ChooseTeam, useChoices } from './ChooseTeam'
import type { Ask } from './IncidentWindow'
import { SendButton } from './SendButton'
import { SentUnsure, type Going } from './SentUnsure'
import { HearTeam, TellTeam } from './TellTeam'
import { usePicked } from './usePicked'
import { useSend } from './useSend'

function Card({
  title,
  hint,
  children,
}: {
  title: ReactNode
  hint?: ReactNode
  children?: ReactNode
}) {
  // The button that was just pressed is gone. Whoever works without a mouse
  // goes on from the new next step, not from the top of the page.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true })
  }, [])
  return (
    <section aria-label="Next step" className="rounded-2xl border-2 border-info/70 bg-panel p-4">
      <h2 ref={heading} tabIndex={-1} className="text-[19px] font-bold outline-none">
        {title}
      </h2>
      {hint && <p className="mt-0.5 text-[15px] text-soft">{hint}</p>}
      {children && <div className="mt-3">{children}</div>}
    </section>
  )
}

interface Said {
  tone: Tone
  text: string
}

function answerOf(request: HelpRequest, teams: Team[], now: number): Said {
  const state = requestState(request, now)
  if (state === 'declined') return { tone: 'warn', text: 'Said no' }
  if (state === 'expired') {
    return { tone: 'warn', text: request.unheard ? ANSWER_UNKNOWN : 'Did not answer' }
  }
  if (state === 'pending') return { tone: 'info', text: 'Asked, waiting' }
  if (state === 'withdrawn') return { tone: 'quiet', text: 'Taken back' }
  return answerOfTeam(
    teams.filter((team) => team.agencyId === request.agencyId),
    now,
  )
}

/** An agency says yes by sending someone. It counts once that person says yes. */
function answerOfTeam(own: Team[], now: number): Said {
  const going = own.filter(isWorking)
  if (going.some((team) => !isWaitingForAnswer(team))) return { tone: 'good', text: 'Said yes' }
  if (going.some((team) => !isLate(team, now))) {
    return { tone: 'info', text: 'Waiting for their team' }
  }
  if (going.some((team) => team.unheard)) return { tone: 'warn', text: ANSWER_UNKNOWN }
  if (going.length > 0) return { tone: 'warn', text: 'Their team did not answer' }
  const lost = own.filter(fellThrough)
  if (lost.length === 0) return { tone: 'good', text: 'Said yes' }
  return lostTeams(lost, now).every(({ kind }) => kind === 'silent')
    ? { tone: 'warn', text: 'Their team did not answer' }
    : { tone: 'warn', text: 'Their team could not go' }
}

/** Agencies that were asked, so nobody asks twice or forgets a "no". */
function AskedAgencies({ incidentId, teams }: { incidentId: string; teams: Team[] }) {
  const { requests } = useLive()
  const names = useNames()
  const now = useNow(1_000)
  const asked = requests.filter((request) => request.incidentId === incidentId)
  if (asked.length === 0) return null
  return (
    <ul className="mt-3 space-y-1.5" aria-label="Agencies asked">
      {asked.map((request) => {
        const { tone, text } = answerOf(request, teams, now)
        return (
          <li key={request.id} className="flex flex-wrap items-center gap-2 text-[14px]">
            <span className="font-semibold">{names.agency(request.agencyId)}</span>
            <Tag tone={tone}>
              {text}{' '}
              {requestState(request, now) === 'pending' && (
                <span className="tnum">{countdown(request.expiresAt, now)}</span>
              )}
            </Tag>
            {requestState(request, now) === 'pending' && (
              <TakeBack requestId={request.id} agency={names.agency(request.agencyId)} />
            )}
            {request.declinedReason && (
              <span className="text-soft">“{request.declinedReason}”</span>
            )}
            {requestState(request, now) === 'pending' && (
              <NobodyThere agencyId={request.agencyId} />
            )}
            {requestState(request, now) === 'expired' && <CallAgency agencyId={request.agencyId} />}
          </li>
        )
      })}
    </ul>
  )
}

function PublicMapChoice({
  text,
  onText,
}: {
  text: string | null
  onText: (text: string | null) => void
}) {
  return (
    <div className="mt-3 rounded-lg border border-line p-3">
      <label
        htmlFor="show-citizens"
        className="flex min-h-6 cursor-pointer items-center gap-3 font-semibold"
      >
        <Tick
          id="show-citizens"
          type="checkbox"
          checked={text !== null}
          onChange={() => {
            onText(text === null ? '' : null)
          }}
        />
        Also show it on the citizens’ map
      </label>
      {text !== null && (
        <div className="mt-3">
          <TextArea
            label="What citizens will read"
            hint="No names, phone numbers or house numbers. This can only be added now."
            placeholder="Fire near the public market. Stay away from the area."
            maxLength={500}
            value={text}
            onChange={(e) => {
              onText(e.target.value)
            }}
          />
          {text.trim() === '' && (
            <p className="mt-2 text-[14px] text-warn">
              Write what citizens will read, or untick it.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

interface Other {
  label: string
  Icon: typeof Copy
  onClick: () => void
  disabled?: boolean
}

function OtherWays({ ways }: { ways: Other[] }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {ways.map(({ label, Icon, onClick, disabled = false }) => (
        <Button key={label} onClick={onClick} disabled={disabled}>
          <Icon size={18} aria-hidden="true" /> {label}
        </Button>
      ))}
    </div>
  )
}

interface Sending {
  /** Confirming and sending are two steps. The card must not change between them. */
  start: () => void
  /** With the people who were chosen but not reached. */
  end: (unsent: string[]) => void
  /** They stay ticked, also when the page has moved on to its next step. */
  unsent: string[]
}

interface SendCardProps {
  incident: Incident
  teams: Team[]
  /** The report still has to be confirmed. */
  check: boolean
  title: string
  hint?: string | undefined
  /** What went wrong, so whoever did not answer can be called from here. */
  troubles: Trouble[]
  /** Other ways out, besides sending someone from here. */
  ways: (confirm: Other) => Other[]
  onSent?: () => void
  sending: Sending
}

function SendingCard({ going, unsure }: { going: Going; unsure: Going | null }) {
  return unsure ? (
    <Card title="The connection was lost">
      <SentUnsure {...unsure} />
    </Card>
  ) : (
    <Card title={`Sending ${going.who}…`}>
      <p role="status" className="text-soft">
        Keep this page open for a moment.
      </p>
    </Card>
  )
}

/** The list updates while they are being sent. Only the people chosen are shown until it is known. */
function useSending(
  { sending, onSent }: Pick<SendCardProps, 'sending' | 'onSent'>,
  names: (uids: string[]) => string,
) {
  const [going, setGoing] = useState<Going | null>(null)
  const { stale } = useLive()
  const { send, unsure } = useSend(names)
  const [busy, run] = useAction()
  const go = (incidentId: string, chosen: Going, first: () => Promise<unknown>) => {
    let left = chosen.uids
    sending.start()
    setGoing(chosen)
    void run(async () => {
      await first()
      left = await send(incidentId, chosen.uids)
      if (left.length < chosen.uids.length) onSent?.()
    }).finally(() => {
      sending.end(left)
      setGoing(null)
    })
  }
  const card = going && <SendingCard going={going} unsure={unsure ?? (stale ? going : null)} />
  return { busy, run, go, card }
}

function SendCard(props: SendCardProps) {
  const { incident, teams, check, title, hint, troubles, ways, sending } = props
  const { choices, located, names } = useChoices(incident, needOf(troubles))
  const { unsent } = sending
  const { picked, pick, paused } = usePicked(
    choices,
    located,
    unsent.length > 0 ? unsent : undefined,
  )
  const [publicText, setPublicText] = useState<string | null>(null)
  const { busy, run, go, card } = useSending(props, names)
  const blank = publicText?.trim() === ''
  const confirm = () => confirmReal(incident, publicText?.trim())
  const who = picked.length > 2 ? `${String(picked.length)} people` : names(picked)

  if (card) return card
  return (
    <>
      <Card title={title} hint={hint}>
        <CallSilent troubles={troubles} />
        <ChooseTeam choices={choices} located={located} picked={picked} onPick={pick} />
        {check && <PublicMapChoice text={publicText} onText={setPublicText} />}
      </Card>
      <SendButton
        label={who && (check ? `It is real. Send ${who}` : `Send ${who}`)}
        busy={busy}
        paused={paused}
        disabled={blank}
        onSend={() => {
          go(incident.id, { uids: picked, who }, () => (check ? confirm() : Promise.resolve()))
        }}
      />
      <OtherWays
        ways={ways({
          label: 'It is real, send later',
          Icon: CheckCircle2,
          disabled: busy || blank,
          onClick: () => {
            void run(confirm, 'Confirmed as real. It needs a team.')
          },
        })}
      />
      <AskedAgencies incidentId={incident.id} teams={teams} />
    </>
  )
}

type Handled = Parameters<typeof markHandled>[0][number]

/** "Nobody else is needed": the only way to clear a problem without sending someone. */
function useDismiss(troubles: Trouble[]): Other {
  const [busy, run] = useAction()
  const all = troubles.flatMap(({ kind, team, request }): Handled[] => {
    if (kind === 'sos') return []
    if (team) return [{ kind: 'team', id: team.dispatchId }]
    return request ? [{ kind: 'request', id: request.id }] : []
  })
  return {
    label: 'Nobody else is needed',
    Icon: Check,
    disabled: busy || all.length === 0,
    onClick: () => {
      void run(() => markHandled(all), 'Noted. The team that is going stays on it.')
    },
  }
}

/** "They have 4:05 left", or whose time is whose when there are more. */
function TimeLeft({ waiting }: { waiting: Team[] }) {
  const names = useNames()
  const now = useNow(1_000)
  const left = (team: Team) => (
    <strong className="tnum text-ink">{countdown(team.answerBy, now)}</strong>
  )
  const [first] = waiting
  if (first && waiting.length === 1) return <>They have {left(first)} left.</>
  return waiting.map((team) => (
    <span key={team.dispatchId}>
      {names.team(team)} has {left(team)} left.{' '}
    </span>
  ))
}

/** Somebody was sent. Says only what is known: a team counts once it said yes. */
function SentCard({
  incident,
  teams,
  onAdd,
  askOthers,
}: {
  incident: Incident
  teams: Team[]
  onAdd: () => void
  askOthers: Other[]
}) {
  const { responder } = useLive()
  const names = useNames()
  const now = useNow(1_000)
  const yes = teams.filter((team) => isWorking(team) && !isWaitingForAnswer(team))
  // Someone whose time is over is no longer waited for, and never under a countdown.
  const waiting = teams
    .filter((team) => isWaitingForAnswer(team) && !isLate(team, now))
    .sort((a, b) => a.answerBy - b.answerBy)
  const lost = lostTeams(teams, now)
  const people =
    yes.length > 0
      ? []
      : waiting.flatMap((team) => responder(team.responderUid) ?? team.person ?? [])
  const title =
    yes.length > 0
      ? yes.map((team) => teamSentence(team, names)).join('. ')
      : waiting.length > 0
        ? `Waiting for ${waiting.map(names.team).join(' and ')} to answer`
        : 'Nobody has said yes yet'
  return (
    <Card
      title={title}
      hint={
        waiting.length > 0 ? (
          <>
            {yes.length > 0 && `Still waiting for ${waiting.map(names.team).join(' and ')}. `}
            <TimeLeft waiting={waiting} />
            {people.length > 0 && ' Call to be sure they saw it.'}
          </>
        ) : (
          'You will be told here if they need help.'
        )
      }
    >
      {lost.length > 0 && (
        <ul className="mb-3 space-y-1">
          {lost.map((trouble) => (
            <li
              key={trouble.team?.dispatchId}
              className="flex items-center gap-2 font-semibold text-warn"
            >
              <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
              {troubleText(trouble, names)}.
            </li>
          ))}
        </ul>
      )}
      <CallSilent troubles={lost} />
      <div className="space-y-2">
        {people.map((person) => (
          <CallResponder key={person.uid} responder={person} big />
        ))}
        <OtherWays
          ways={[{ label: 'Send another team', Icon: Siren, onClick: onAdd }, ...askOthers]}
        />
      </div>
      <AskedAgencies incidentId={incident.id} teams={teams} />
    </Card>
  )
}

function TakeBack({ requestId, agency }: { requestId: string; agency: string }) {
  const [busy, run] = useAction()
  return (
    <Button
      className="px-3"
      busy={busy}
      onClick={() => {
        void run(() => takeBackRequest(requestId), `The request to ${agency} is taken back.`)
      }}
    >
      Take it back<span className="sr-only"> from {agency}</span>
    </Button>
  )
}

function DoneCard({ incident, onReopen }: { incident: Incident; onReopen: () => void }) {
  const [busy, run] = useAction()
  const title = doneStatus(incident.status)
  if (incident.status === 'closed' || incident.status === 'cancelled_false_report') {
    return (
      <Card title={title}>
        {/* Then that button stands with what the citizen wrote. */}
        {!incident.citizen?.isNotSolved && <Button onClick={onReopen}>Open it again</Button>}
      </Card>
    )
  }
  if (incident.mergedInto) {
    return (
      <Card title={title} hint="If they are not the same, make this its own incident again.">
        <div className="flex flex-wrap gap-2">
          <Link
            to={`/incidents/${incident.mergedInto}`}
            className="inline-flex min-h-11 items-center rounded-lg bg-act px-4 font-semibold text-white"
          >
            Go to the joined incident
          </Link>
          <Button
            busy={busy}
            onClick={() => {
              void run(() => separateReport(incident.id), 'Separated. It needs to be checked.')
            }}
          >
            Separate
          </Button>
        </div>
      </Card>
    )
  }
  return <Card title={title} hint="Nothing more to do here." />
}

/** What to say above the list of people to send. */
function sendTitle(look: Look, asked: string | undefined, help: string, going = '') {
  if (look.stage === 'check') {
    return { title: 'Is it real? Who should go?', hint: 'Call the citizen if you are not sure.' }
  }
  const kind = look.troubles[0]?.kind
  if (kind && kind !== 'no_team') return { title: help, hint: going }
  if (asked) {
    return { title: `Waiting for ${asked} to answer`, hint: 'You can also send someone yourself.' }
  }
  return { title: 'Who should go?' }
}

interface StepProps {
  incident: Incident
  teams: Team[]
  look: Look
  ask: Ask
}

/** The people of a town can all be out at once. Then somebody above has to know it. */
const askProvinceWays = (level: string, incident: Incident, ask: Ask, check = false): Other[] =>
  level === 'town' && !incident.provinceAsks
    ? [
        {
          label: check ? 'It is real. Ask the province' : 'Ask the province',
          Icon: Landmark,
          onClick: ask('province'),
        },
      ]
    : []

const askAgencyWay = (ask: StepProps['ask'], check = false): Other => ({
  label: check ? 'It is real. Ask an agency' : 'Ask an agency',
  Icon: HandHelping,
  onClick: ask('agency'),
})

function CheckOrSend({ incident, teams, look, ask, sending }: StepProps & { sending: Sending }) {
  const { around, scope } = useLive()
  const names = useNames()
  const now = useNow()
  const check = look.stage === 'check'
  const pending = around(incident.id).requests.find((one) => requestState(one, now) === 'pending')
  return (
    <SendCard
      // A report being checked and one that needs a team start with a fresh choice.
      key={look.stage}
      incident={incident}
      teams={teams}
      check={check}
      {...sendTitle(
        look,
        pending && names.agency(pending.agencyId),
        helpTitle(look.troubles, names),
      )}
      troubles={look.troubles}
      ways={(confirm) =>
        check
          ? [
              askAgencyWay(ask, true),
              ...askProvinceWays(scope.level, incident, ask, true),
              confirm,
              { label: 'Same as another', Icon: Copy, onClick: ask('join') },
              { label: 'Not real', Icon: XCircle, onClick: ask('notReal') },
            ]
          : [
              askAgencyWay(ask),
              ...askProvinceWays(scope.level, incident, ask),
              { label: 'No team needed', Icon: CheckCircle2, onClick: ask('close') },
            ]
      }
      sending={sending}
    />
  )
}

/** Teams are out. Only trouble, or a wish to send more, brings the list of people back. */
function WhileMoving({ incident, teams, look, ask, sending }: StepProps & { sending: Sending }) {
  const names = useNames()
  const { scope } = useLive()
  const askOthers = [askAgencyWay(ask), ...askProvinceWays(scope.level, incident, ask)]
  const [adding, setAdding] = useState(false)
  const dismiss = useDismiss(look.troubles)
  const trouble = look.troubles.length > 0
  const stopAdding = () => {
    setAdding(false)
  }
  if (!trouble && !adding) {
    return (
      <SentCard
        incident={incident}
        teams={teams}
        askOthers={askOthers}
        onAdd={() => {
          setAdding(true)
        }}
      />
    )
  }
  const going = teams.filter((team) => isWorking(team) && !isWaitingForAnswer(team))
  const words = trouble
    ? sendTitle(
        look,
        undefined,
        helpTitle(look.troubles, names),
        going.map((team) => `${teamSentence(team, names)}.`).join(' '),
      )
    : { title: 'Send another team', hint: 'The first team stays on it.' }
  return (
    <SendCard
      incident={incident}
      teams={teams}
      check={false}
      {...words}
      troubles={look.troubles}
      ways={() => [
        ...askOthers,
        trouble ? dismiss : { label: 'Go back', Icon: XCircle, onClick: stopAdding },
      ]}
      sending={sending}
      onSent={stopAdding}
    />
  )
}

const CAN_OPEN_AGAIN = ['resolved', 'closed']

/** Their call for help got here together with "done", or after the incident was closed. */
function HelpAfterEnd({
  incident,
  look,
  late: { kind, team },
}: Pick<StepProps, 'incident' | 'look'> & { late: Trouble }) {
  const isHelp = kind === 'backup'
  const what = (isHelp ? team?.backupReason : team?.told?.words.join('. ')) ?? 'more help'
  const names = useNames()
  const [busy, run] = useAction()
  const { label, Icon, onClick, disabled = false } = useDismiss(look.troubles)
  return (
    <Card
      title={helpTitle(look.troubles, names)}
      hint={
        isHelp
          ? 'They also said that they are finished, so call them if you are not sure.'
          : 'This got here after their job had ended. Call them if you are not sure.'
      }
    >
      <div className="space-y-2">
        <Button
          look="act"
          big
          className="w-full"
          busy={busy}
          onClick={() => {
            void run(
              () => openAgain(incident, `The team asked for more help: ${what}`),
              'Open again. Now choose who should go.',
            )
          }}
        >
          <Siren size={20} aria-hidden="true" /> Open it again to send help
        </Button>
        <Button className="w-full" onClick={onClick} disabled={disabled}>
          <Icon size={18} aria-hidden="true" /> {label}
        </Button>
      </div>
    </Card>
  )
}

/** The one thing to do now. Everything else on the page supports this decision. */
export function NextStep({ incident, teams, ask }: Omit<StepProps, 'look'>) {
  const { around } = useLive()
  const now = useNow()
  const [held, setHeld] = useState<Look | null>(null)
  const [unsent, setUnsent] = useState<string[]>([])
  const live = lookAt(incident, { ...around(incident.id), teams }, now)
  const all = held ?? live
  // News for a team has its own box. It never brings the list of people back.
  const look = { ...all, troubles: all.troubles.filter((one) => !isNews(one)) }
  const step: StepProps = { incident, teams, look, ask }
  const sending: Sending = {
    start: () => {
      setHeld(live)
    },
    end: (left) => {
      setUnsent(left)
      setHeld(null)
    },
    unsent,
  }
  const late = look.troubles.find(({ kind }) => isAfterEnd(kind))
  const isOver = look.stage === 'close' || look.stage === 'done'
  if (isOver && late && CAN_OPEN_AGAIN.includes(incident.status)) {
    return <HelpAfterEnd incident={incident} look={look} late={late} />
  }
  const card: Record<Stage, ReactNode> = {
    check: <CheckOrSend {...step} sending={sending} />,
    send: <CheckOrSend {...step} sending={sending} />,
    moving: <WhileMoving {...step} sending={sending} />,
    close: (
      <Card title="The team says it is finished" hint="Read their note, then close it.">
        <Button look="act" big className="w-full" onClick={step.ask('close')}>
          <CheckCircle2 size={20} aria-hidden="true" /> Close this incident
        </Button>
      </Card>
    ),
    done: <DoneCard incident={incident} onReopen={step.ask('reopen')} />,
  }
  return (
    <>
      <HearTeam teams={teams} />
      <TellTeam teams={teams} />
      {card[look.stage]}
    </>
  )
}
