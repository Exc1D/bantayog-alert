import {
  dispatchLifeSafetySchema,
  pinSchema,
  teamNewsSchema,
  type DispatchLifeSafety,
  type Pin,
  type TeamNews,
} from '@bantayog/shared-validators'
import { toMillis } from '../lib/to-millis'
import { isWaiting, type Saved } from './outbox'

/** What the screens show: one word for each thing a person can be doing. */
export type Stage =
  | 'asked'
  | 'said_yes'
  | 'on_the_way'
  | 'at_scene'
  | 'finished'
  | 'said_no'
  | 'stopped'
  /** The office took it back. */
  | 'called_off'
  | 'someone_else'
  /** The time to answer ran out. */
  | 'too_late'

const STAGES: Record<string, Stage> = {
  pending: 'asked',
  escalated: 'asked',
  accepted: 'said_yes',
  acknowledged: 'said_yes',
  en_route: 'on_the_way',
  on_scene: 'at_scene',
  resolved: 'finished',
  declined: 'said_no',
  unable_to_complete: 'stopped',
  cancelled: 'called_off',
  superseded: 'someone_else',
  needs_admin: 'too_late',
  timed_out: 'too_late',
}

/** The id of the made-up job in practice. The server knows no job like this. */
export const PRACTICE_JOB = 'practice'

const HELP = ['called', 'coming', 'there', 'cannot_come'] as const

export interface Job {
  id: string
  reportId: string
  /** The server's own word, for what is allowed next. */
  status: string
  /** As the server knows it. */
  stage: Stage
  type: string
  severity: string
  town: string
  townId: string
  barangay: string
  landmark: string
  pin: Pin
  location?: { lat: number; lng: number }
  people?: DispatchLifeSafety
  sentAt: number
  changedAt: number
  answerBy: number
  /** What changed since they were sent. */
  news?: { at: number; what: TeamNews[] }
  /** An SOS nobody at the office has answered yet. */
  sosAt?: number
  /** The same moment by the clock of this phone, or `sosAt` if that is earlier. */
  sosPressedAt?: number
  sosAnsweredAt?: number
  /** Somebody at the office opened it. */
  sosSeenAt?: number
  /** What the office found out about them. */
  sosOutcome?: 'safe' | 'help_there'
  backupAt?: number
  backupWhat?: string
  /** Who was sent after they asked. The office's word, never a guess. */
  help?: { state: (typeof HELP)[number]; who: string[]; at: number }
  /** The office said that nobody else is needed. */
  handledAt?: number
  replacedAt?: number
  /** The last thing this team told the office. Proof that it arrived. */
  says?: { text: string; at: number; gotAt?: number }
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const record = (value: unknown) => (value ?? {}) as Record<string, unknown>
/** The town form says "unknown" when the caller did not know. That is not a place. */
const place = (value: unknown) => (/^unknown$/i.test(text(value)) ? '' : text(value))

function toLocation(value: unknown): Job['location'] {
  const { lat, lng } = record(value)
  return typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : undefined
}

function toNews(value: unknown): Job['news'] {
  const { at, what } = record(value)
  const news = teamNewsSchema.options.filter((one) => Array.isArray(what) && what.includes(one))
  return news.length > 0 ? { at: toMillis(at) ?? 0, what: news } : undefined
}

/** Dispatches from before the pin was marked say it only through the caller. */
function toPin(value: unknown, people: DispatchLifeSafety | undefined): Pin {
  const pin = pinSchema.safeParse(value)
  if (pin.success) return pin.data
  return people?.reporterOnScene === false ? 'caller' : 'exact'
}

function toSays(value: unknown): Job['says'] {
  const said = text(record(value).text)
  if (!said) return undefined
  const { at, gotAt } = record(value)
  return { text: said, at: toMillis(at) ?? 0, gotAt: toMillis(gotAt) ?? toMillis(at) ?? 0 }
}

function toHelp(value: unknown): Job['help'] {
  const { state, who, at } = record(value)
  const known = HELP.find((one) => one === state)
  if (!known) return undefined
  return { state: known, who: Array.isArray(who) ? who.map(text) : [], at: toMillis(at) ?? 0 }
}

const toOutcome = (value: unknown) => (value === 'safe' || value === 'help_there' ? value : null)

function toSos(doc: Record<string, unknown>) {
  const sosAt = toMillis(doc.sosTriggeredAt) ?? 0
  return { sosAt, sosPressedAt: Math.min(sosAt, toMillis(doc.sosPressedAt) ?? sosAt) }
}

const TIMES = {
  sosAnsweredAt: 'sosAnsweredAt',
  sosSeenAt: 'sosSeenAt',
  backupAt: 'backupRequestedAt',
  replacedAt: 'supersededAt',
  handledAt: 'handledAt',
} as const

function toTimes(doc: Record<string, unknown>) {
  const times = Object.entries(TIMES).map(([ours, theirs]) => [ours, toMillis(doc[theirs])])
  return Object.fromEntries(times.filter(([, at]) => at !== undefined)) as Pick<
    Job,
    keyof typeof TIMES
  >
}

/**
 * Never fails: a field this build does not know, or one that is broken, must not
 * hide the job itself.
 */
export function toJob(id: string, doc: Record<string, unknown>): Job {
  const incident = record(doc.incident)
  const people = dispatchLifeSafetySchema.safeParse(doc.lifeSafety)
  const lifeSafety = people.success ? people.data : undefined
  const location = toLocation(incident.location)
  const news = toNews(doc.tell)
  const says = toSays(doc.says)
  const help = toHelp(doc.help)
  const sosOutcome = toOutcome(doc.sosOutcome)
  const status = text(doc.status)
  return {
    ...{ id, status, reportId: text(doc.reportId) },
    stage: STAGES[status] ?? 'asked',
    type: text(incident.reportType) || 'other',
    severity: text(incident.severity),
    town: place(incident.municipalityLabel),
    townId: text(doc.municipalityId) || text(record(doc.assignedTo).municipalityId),
    barangay: place(incident.barangayId),
    landmark: text(incident.landmark),
    pin: toPin(incident.pin, lifeSafety),
    ...(location && { location }),
    ...(lifeSafety && { people: lifeSafety }),
    sentAt: toMillis(doc.dispatchedAt) ?? 0,
    // Not lastStatusAt: an SOS changes that too.
    changedAt: toMillis(doc.statusUpdatedAt) ?? toMillis(doc.lastStatusAt) ?? 0,
    answerBy: toMillis(doc.acknowledgementDeadlineAt) ?? 0,
    ...(news && { news }),
    ...(says && { says }),
    ...(help && { help }),
    ...(sosOutcome && { sosOutcome }),
    ...(text(doc.backupReason) && { backupWhat: text(doc.backupReason) }),
    ...(doc.sosOpen === true && toSos(doc)),
    ...toTimes(doc),
  }
}

const AFTER: Partial<Record<Saved['update']['kind'], Stage>> = {
  accept: 'said_yes',
  finish: 'finished',
  decline: 'said_no',
  stop: 'stopped',
}

const ENDED_BY_OFFICE: readonly Stage[] = ['called_off', 'someone_else', 'too_late']
export const isOpen = (stage: Stage) =>
  ['asked', 'said_yes', 'on_the_way', 'at_scene'].includes(stage)

export const isWorking = (stage: Stage) => isOpen(stage) && stage !== 'asked'
export const endedByOffice = (stage: Stage) => ENDED_BY_OFFICE.includes(stage)

/** Where the responder stands by their own word, which the office may not have yet. */
export function stageNow(job: Job, waiting: Saved[]): Stage {
  if (!isOpen(job.stage)) return job.stage
  let stage = job.stage
  for (const { update, dispatchId } of waiting) {
    if (dispatchId !== job.id) continue
    if (update.kind === 'step') {
      if (update.to !== 'acknowledged') stage = STAGES[update.to] ?? stage
    } else stage = AFTER[update.kind] ?? stage
  }
  return stage
}

export interface JobNow extends Job {
  /** Where the responder stands by their own word. */
  now: Stage
  /** What the office does not have yet, oldest first. */
  waiting: Saved[]
  /** What the office did not take. */
  refused: Saved[]
}

type Kind = Saved['update']['kind']
const IN_ORDER = ['pending', 'accepted', 'acknowledged', 'en_route', 'on_scene', 'resolved']

const ANSWERS: Partial<Record<Kind, string>> = { accept: 'accepted', decline: 'declined' }
const ENDS: Partial<Record<Kind, string>> = { finish: 'resolved', stop: 'unable_to_complete' }

/** The server's word for a job after this update, or null when the job has that already. */
function newStatus(job: Job, update: Saved['update']): string | null {
  if (!isOpen(job.stage)) return null
  if (update.kind === 'step') {
    return IN_ORDER.indexOf(update.to) > IN_ORDER.indexOf(job.status) ? update.to : null
  }
  const answer = job.stage === 'asked' ? ANSWERS[update.kind] : undefined
  return answer ?? ENDS[update.kind] ?? null
}

function movedOn(job: Job, status: string | null, changedAt: number): Job {
  const stage = status && STAGES[status]
  return stage ? { ...job, status, stage, changedAt } : job
}

function inDanger(job: Job, sosAt: number, pressedAt: number): Job {
  if (Math.max(job.sosAt ?? 0, job.sosAnsweredAt ?? 0) >= sosAt) return job
  const { sosSeenAt: _, ...rest } = job
  return { ...rest, sosAt, sosPressedAt: Math.min(sosAt, pressedAt) }
}

/**
 * The job as the server has it, after an update that it took. Gives back the same job
 * when there is nothing to add: then the phone's own copy shows it already.
 */
export function asTold(job: Job, { update, at, arrivedAt = 0, callAt }: Saved): Job {
  // Sent to them again since then: that is a new call, and it must ring.
  if (callAt !== undefined && callAt !== job.sentAt) return job
  switch (update.kind) {
    case 'backup':
      if ((job.backupAt ?? 0) >= arrivedAt) return job
      return { ...job, backupAt: arrivedAt, backupWhat: update.reason }
    case 'say':
      if ((job.says?.at ?? 0) >= arrivedAt) return job
      return { ...job, says: { text: update.text, at: arrivedAt } }
    case 'seen': {
      const { news, ...rest } = job
      return news?.at === update.newsAt ? rest : job
    }
    case 'sos':
      return inDanger(job, arrivedAt, at)
    default:
      return movedOn(job, newStatus(job, update), arrivedAt)
  }
}

/** A job as the office has it, with what this phone still has to tell about it. */
export function withSaved(job: Job, mine: Saved[]): JobNow {
  const its = mine.filter(({ dispatchId }) => dispatchId === job.id)
  const known = its.filter(({ arrivedAt }) => arrivedAt !== undefined).reduce(asTold, job)
  const waiting = its.filter(isWaiting)
  const refused = its.filter(({ isRefused }) => isRefused)
  return { ...known, now: stageNow(known, waiting), waiting, refused }
}
