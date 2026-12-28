import {
  dispatchLifeSafetySchema,
  pinSchema,
  teamNewsSchema,
  type DispatchLifeSafety,
  type Pin,
  type TeamNews,
} from '@bantayog/shared-validators'
import { toMillis } from '../lib/to-millis'
import type { Saved } from './outbox'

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
  replacedAt?: number
  /** The last thing this team told the office. Proof that it arrived. */
  says?: { text: string; at: number }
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
  return said ? { text: said, at: toMillis(record(value).at) ?? 0 } : undefined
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
const isOpen = (stage: Stage) => ['asked', 'said_yes', 'on_the_way', 'at_scene'].includes(stage)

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

/** A job, with what this phone still has to tell about it. */
export function withSaved(job: Job, mine: Saved[]): JobNow {
  const its = mine.filter(({ dispatchId }) => dispatchId === job.id)
  const waiting = its.filter(({ isRefused }) => !isRefused)
  const refused = its.filter(({ isRefused }) => isRefused)
  return { ...job, now: stageNow(job, waiting), waiting, refused }
}
