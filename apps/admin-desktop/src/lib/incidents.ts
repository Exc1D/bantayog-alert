import type {
  DispatchLifeSafety,
  Pin,
  ProvinceAsk,
  RollCall,
  Skill,
  TeamNews,
} from '@bantayog/shared-validators'
import { toAskedAll, type AskedAll } from './asked-all'
import { toAsk, toPhotos, type Ask, type TeamPhoto } from './asks'
import type { Unheard } from './line'
import { SKILLED_FOR } from './skills'
import {
  isOnePlace,
  isProvinceNeed,
  kmBetween,
  lifeSafetyFromOps,
  pinSchema,
  placeFromOps,
  isCallingForHelp,
  rollCallsOf,
  skillsOf,
  teamNewsSchema,
} from '@bantayog/shared-validators'

/**
 * The rules behind the Incidents screen: which group an incident belongs to,
 * which one comes first, and who is the best team to send. No Firebase here,
 * so every rule can be tested on its own.
 */

export type LifeSafety = DispatchLifeSafety
export type Severity = 'high' | 'medium' | 'low'

export interface Place {
  lat: number
  lng: number
}

/** What it is and where, as far as anyone knows. */
export interface What {
  type: string
  severity: Severity
  town: string
  barangay: string
  place?: Place
  /** Set when the pin is not where the people are, only where the caller or the town is. */
  doubt?: Exclude<Pin, 'exact'>
  /** In words: "Across from the chapel". */
  landmark?: string
  /** The report is here, but not yet who is at risk or whether the pin is right. */
  partial?: true
}

export interface Incident extends What {
  id: string
  status: string
  townId: string
  description: string
  reportedAt: number
  isPublic: boolean
  /** When its status last changed. */
  changedAt: number
  lifeSafety?: LifeSafety
  /** One of our responders saw it, so there is no citizen to write to. */
  isFromTeam?: true
  /** The incident this report was joined into. */
  mergedInto?: string
  /** The person who reported wrote to us, and nobody has read it yet. */
  citizen?: {
    since: number
    /** Whose report it is about: this one, or ones that were joined into it. */
    from: string[]
    isNotSolved?: boolean
  }
  /** What they answered to "Do you still need help there?", and who did not. */
  askedAll?: AskedAll
  /** Who is in danger as this one person told it, without the reports joined into it. */
  ownLife?: LifeSafety
  /** The town asked the province for help with it. */
  provinceAsks?: ProvinceAsk[]
  /** The same, seen from the province: it is for us to answer. */
  isAskedOfUs?: true
}

/** What their phone said to one try to see its picture. */
export interface WatchAnswer {
  answer?: string
  refused?: 'busy' | 'cannot'
}

export interface Team {
  dispatchId: string
  incidentId: string
  status: string
  responderUid: string
  agencyId: string
  townId: string
  sentAt: number
  changedAt: number
  answerBy: number
  /** False when the alert could not reach the phone. */
  alertReached: boolean
  note?: string
  /** An SOS nobody has answered. The responder is in danger themselves. */
  sosAt?: number
  /** The same moment by the clock of their phone, or `sosAt` if that is earlier. */
  sosPressedAt?: number
  sosByUid?: string
  /** Their phone says already that an office has seen it. */
  sosSeen?: true
  backupAt?: number
  backupReason?: string
  /** The last thing the team told the office from the field. */
  says?: { text: string; at: number }
  photos: TeamPhoto[]
  /** The office may look through their phone, and since when. */
  camera?: { on: boolean; at: number }
  /** By the name of the try. */
  watch?: Record<string, WatchAnswer>
  /** What they told, and nobody here has reacted to it yet. */
  told?: { at: number; words: string[] }
  /** The place moved, and they are on the way again from the old one. */
  toNewPlace?: boolean
  /** When they read in the app what the office had changed. */
  sawNewsAt?: number
  /** Everything that went wrong before this moment was dealt with. */
  handledAt?: number
  /** Someone else was sent, or the incident closed. An agency cannot see that itself. */
  movedOnAt?: number
  sentByProvince?: boolean
  /** What changed since they were sent, and nobody has told them yet. */
  tell?: { at: number; what: TeamNews[] }
  unheard?: Unheard
  /** Their time ran out, and only then someone else took over. */
  wentSilent?: boolean
  /** Who they are, for a town that cannot look up staff of another town. */
  person?: Pick<Responder, 'uid' | 'name' | 'phone'>
  /** Who took this job over. */
  replacedBy?: Pick<Team, 'responderUid' | 'agencyId'>
  /** What and where, for agencies that cannot read the report itself. */
  incident?: What
  lifeSafety?: LifeSafety
}

type Availability = 'available' | 'busy' | 'off_duty'

export interface Responder {
  uid: string
  name: string
  agencyId: string
  townId: string
  availability: Availability
  active: boolean
  /** Switched off by an admin, who can switch it on again. */
  paused: boolean
  canReceiveAlerts: boolean
  /** The account was made, and nobody has used the app with it. */
  isNew?: true
  lastSeenAt: number
  phone?: string
  /** They sign in with it. */
  email?: string
  skills: Skill[]
  /** What an office asked them while they were on no job. */
  ask?: Ask
  /** The answers they gave before that. */
  askedBefore?: Ask[]
  photos: TeamPhoto[]
  /** What was asked of everybody, and what they said. "Are you safe?" first. */
  calls?: RollCall[]
}

export interface Agency {
  id: string
  name: string
  code: string
  /** The office's own number. Everybody who signed in can read it. */
  phone?: string
}

export interface HelpRequest {
  id: string
  incidentId: string
  townId: string
  agencyId: string
  status: string
  message: string
  declinedReason?: string
  createdAt: number
  expiresAt: number
  answeredAt?: number
  handledAt?: number
  unheard?: Unheard
  incident?: What & Pick<Incident, 'description' | 'reportedAt' | 'lifeSafety'>
}

const WORKING = ['pending', 'accepted', 'acknowledged', 'en_route', 'on_scene', 'escalated']
const NO_ANSWER = ['declined', 'needs_admin', 'unable_to_complete', 'timed_out']

export const isWorking = (team: Pick<Team, 'status'>) => WORKING.includes(team.status)
export const isWaitingForAnswer = (team: Pick<Team, 'status'>) =>
  team.status === 'pending' || team.status === 'escalated'
/** Their time to answer is over. */
export const isLate = (team: Pick<Team, 'status' | 'answerBy' | 'unheard'>, now: number) =>
  isWaitingForAnswer(team) && team.answerBy < now && team.unheard !== 'checking'
export const fellThrough = (team: Pick<Team, 'status'>) => NO_ANSWER.includes(team.status)

// ---------------------------------------------------------------- reading ---

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function toMillis(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') return Date.parse(value) || 0
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis()
  }
  return 0
}

function toSeverity(value: unknown): Severity {
  return value === 'high' || value === 'medium' ? value : 'low'
}

function toPlace(value: unknown): Place | undefined {
  const { lat, lng } = (value ?? {}) as { lat?: unknown; lng?: unknown }
  if (typeof lat !== 'number' || typeof lng !== 'number') return undefined
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : undefined
}

/** Reports sent by GPS have no barangay. The server writes that as "unknown". */
const toBarangay = (value: unknown) => (value === 'unknown' ? '' : text(value))

function toWhere(pin: unknown, words: unknown): Pick<What, 'doubt' | 'landmark'> {
  const known = pinSchema.safeParse(pin).data
  const landmark = text(words)
  return {
    ...(known && known !== 'exact' && { doubt: known }),
    ...(landmark && { landmark }),
  }
}

/** Someone trapped is never less than high danger, whatever the caller chose. */
const dangerOf = (severity: unknown, lifeSafety: LifeSafety | undefined): Severity =>
  lifeSafety?.trapped ? 'high' : toSeverity(severity)

/** The copy of an incident that agencies get, on a request or on their own team. */
function toWhat(copy: Record<string, unknown>, lifeSafety: LifeSafety | undefined): What {
  const place = toPlace(copy.location)
  return {
    type: text(copy.reportType) || 'other',
    severity: dangerOf(copy.severity, lifeSafety),
    town: text(copy.municipalityLabel),
    barangay: toBarangay(copy.barangayId),
    ...(place && { place }),
    ...toWhere(copy.pin, copy.landmark),
  }
}

function toCitizen(value: unknown): Pick<Incident, 'citizen'> {
  const { waits, since, from, notSolved } = (value ?? {}) as Record<string, unknown>
  const isNotSolved = Array.isArray(notSolved) && notSolved.length > 0
  if (waits !== true) return {}
  return {
    citizen: {
      since: toMillis(since),
      from: Array.isArray(from) ? from.map(text) : [],
      ...(isNotSolved && { isNotSolved }),
    },
  }
}

const isAnswer = (value: unknown): value is NonNullable<ProvinceAsk['answer']> =>
  value === 'helps' || value === 'cannot'

function toProvinceAsk(value: unknown): ProvinceAsk[] {
  const { need, at, answer, answeredAt, withdrawnAt } = (value ?? {}) as Record<string, unknown>
  if (!isProvinceNeed(need) || typeof at !== 'number') return []
  return [
    {
      ...{ need, at },
      ...(isAnswer(answer) && { answer, answeredAt: toMillis(answeredAt) }),
      ...(toMillis(withdrawnAt) > 0 && { withdrawnAt: toMillis(withdrawnAt) }),
    },
  ]
}

/** What was asked before it was opened again is about the first time. */
function toProvinceAsks({
  provinceAsks: all,
  status,
  lastStatusAt,
}: Record<string, unknown>): Pick<Incident, 'provinceAsks'> {
  const since = status === 'reopened' ? toMillis(lastStatusAt) : 0
  const asks = (Array.isArray(all) ? all : []).flatMap(toProvinceAsk)
  const now = asks.filter(({ at }) => at >= since)
  return now.length > 0 ? { provinceAsks: now } : {}
}

/** `ops` is the office's own record of the report: who is at risk, and if the pin is right. */
export function toIncident(
  id: string,
  doc: Record<string, unknown>,
  ops?: Record<string, unknown>,
): Incident {
  const place = toPlace(doc.publicLocation)
  const { pin, landmark } = placeFromOps(ops)
  const lifeSafety = lifeSafetyFromOps(ops)
  const mergedInto = text(doc.mergedInto)
  // The first call counts, also when it was joined into this report later.
  const reportedAt = toMillis(doc.firstReportedAt ?? doc.submittedAt ?? doc.createdAt)
  const askedAll = toAskedAll(doc.askedAll)
  const ownLife = lifeSafetyFromOps({ triage: ops?.triage })
  return {
    id,
    type: text(doc.reportType) || 'other',
    severity: dangerOf(doc.severity, lifeSafety),
    status: text(doc.status),
    townId: text(doc.municipalityId),
    town: text(doc.municipalityLabel) || text(doc.municipalityId),
    barangay: toBarangay(doc.barangayId),
    description: text(doc.description),
    reportedAt,
    changedAt: toMillis(doc.lastStatusAt) || reportedAt,
    isPublic: doc.visibilityClass === 'public_alertable',
    ...(place && { place }),
    ...toWhere(pin, landmark),
    ...(lifeSafety && { lifeSafety }),
    ...(mergedInto && { mergedInto }),
    ...(doc.reporterRole === 'responder' && { isFromTeam: true as const }),
    ...toCitizen(doc.citizen),
    ...(askedAll && { askedAll }),
    ...(ownLife && { ownLife }),
    ...toProvinceAsks(doc),
  }
}

/**
 * A report whose office record may not have been read yet. Until then it has no
 * pin and no danger level, because both would be a guess.
 */
export function toLiveIncident(
  id: string,
  doc: Record<string, unknown>,
  ops: Record<string, unknown> | undefined,
): Incident {
  if (ops) return toIncident(id, doc, ops)
  const { place: _, ...known } = toIncident(id, doc)
  return { ...known, partial: true }
}

/** "admin_error" is the server's word for something, not a person's. */
export const isCode = (value: unknown) => /^[a-z]+(_[a-z]+)+$/.test(text(value))

/** How the person who was sent is called and reached. */
function toPerson(value: unknown): Team['person'] {
  const { uid, name, phone } = (value ?? {}) as Record<string, unknown>
  if (!text(uid) || !text(name)) return undefined
  return { uid: text(uid), name: text(name), ...(text(phone) && { phone: text(phone) }) }
}

/** Replaced after their time to answer ran out, without ever saying yes. */
function wasSilent(doc: Record<string, unknown>): boolean {
  const deadline = toMillis(doc.acknowledgementDeadlineAt)
  const ended = toMillis(doc.supersededAt)
  return doc.status === 'superseded' && doc.acceptedAt == null && deadline > 0 && ended >= deadline
}

/** What went wrong with a team, and what became of it. */
function toOutcome(doc: Record<string, unknown>, uid: string): Partial<Team> {
  const replacedBy = doc.replacedBy as Record<string, unknown> | undefined
  return {
    ...(doc.sosOpen === true && {
      sosAt: toMillis(doc.sosTriggeredAt),
      sosPressedAt: Math.min(toMillis(doc.sosTriggeredAt), toMillis(doc.sosPressedAt) || Infinity),
      sosByUid: text(doc.sosByUid) || uid,
      ...(doc.sosSeenAt != null && { sosSeen: true }),
    }),
    ...(doc.handledAt != null && { handledAt: toMillis(doc.handledAt) }),
    ...(doc.movedOnAt != null && { movedOnAt: toMillis(doc.movedOnAt) }),
    ...(wasSilent(doc) && { wentSilent: true }),
    ...(replacedBy && {
      replacedBy: { responderUid: text(replacedBy.uid), agencyId: text(replacedBy.agencyId) },
    }),
  }
}

/** What they asked for or told, and when it got here. */
const toCalls = (doc: Record<string, unknown>): Partial<Team> => ({
  ...(doc.toNewPlace === true && { toNewPlace: true }),
  ...(doc.backupRequestedAt != null && {
    backupAt: toMillis(doc.backupRequestedAt),
    backupReason: text(doc.backupReason),
  }),
})

function toSays(value: unknown): Team['says'] {
  const { text: said, at } = (value ?? {}) as Record<string, unknown>
  return text(said) ? { text: text(said), at: toMillis(at) } : undefined
}

function toCamera(doc: Record<string, unknown>): Partial<Team> {
  const { on, at } = (doc.camera ?? {}) as Record<string, unknown>
  if (typeof on !== 'boolean') return {}
  const watch = doc.watch as Team['watch']
  return { camera: { on, at: toMillis(at) }, ...(watch && { watch }) }
}

function toTell(value: unknown): Team['tell'] {
  const { at, what } = (value ?? {}) as { at?: unknown; what?: unknown }
  const news = teamNewsSchema.options.filter((one) => Array.isArray(what) && what.includes(one))
  return news.length > 0 ? { at: toMillis(at), what: news } : undefined
}

function toTold(value: unknown): Team['told'] {
  const { at, words } = (value ?? {}) as { at?: unknown; words?: unknown }
  const said = Array.isArray(words) ? words.map(text).filter(Boolean) : []
  return said.length > 0 ? { at: toMillis(at), words: said } : undefined
}

/** The office can look through their phone now. */
export const hasCamera = (team: Team) => isWorking(team) && team.camera?.on === true

export function toTeam(dispatchId: string, doc: Record<string, unknown>): Team {
  const assignedTo = (doc.assignedTo ?? {}) as Record<string, unknown>
  const incident = doc.incident as Record<string, unknown> | undefined
  const note =
    text(doc.resolutionSummary) ||
    text(doc.unableToCompleteReason) ||
    text(doc.declineReason) ||
    (isCode(doc.cancelReason) ? '' : text(doc.cancelReason))
  const sentAt = toMillis(doc.dispatchedAt)
  const lifeSafety = doc.lifeSafety as LifeSafety | undefined
  const person = toPerson(doc.person)
  const tell = toTell(doc.tell)
  const says = toSays(doc.says)
  const told = toTold(doc.told)
  return {
    dispatchId,
    incidentId: text(doc.reportId),
    status: text(doc.status),
    responderUid: text(assignedTo.uid),
    agencyId: text(assignedTo.agencyId),
    townId: text(doc.municipalityId),
    sentAt,
    changedAt: toMillis(doc.statusUpdatedAt) || sentAt,
    answerBy: toMillis(doc.acknowledgementDeadlineAt),
    photos: toPhotos(doc.photos),
    alertReached: doc.fcmResult !== 'no_token' && doc.fcmResult !== 'network_error',
    ...(note && { note }),
    ...toOutcome(doc, text(assignedTo.uid)),
    ...toCalls(doc),
    ...toCamera(doc),
    ...(doc.sentByProvince === true && { sentByProvince: true }),
    ...(person && { person }),
    ...(tell && { tell }),
    ...(says && { says }),
    ...(told && { told }),
    ...(toMillis(doc.sawNewsAt) > 0 && { sawNewsAt: toMillis(doc.sawNewsAt) }),
    ...(incident && { incident: toWhat(incident, lifeSafety) }),
    ...(lifeSafety && { lifeSafety }),
  }
}

/** Nothing was ever changed in it, and no phone is connected. */
const isUnused = (doc: Record<string, unknown>, hasPhone: boolean) =>
  !hasPhone &&
  toMillis(doc.createdAt) > 0 &&
  toMillis(doc.updatedAt) <= toMillis(doc.createdAt) &&
  Math.max(toMillis(doc.lastSeenAt), toMillis(doc.lastTelemetryAt)) === 0

export function toResponder(uid: string, doc: Record<string, unknown>): Responder {
  const status = text(doc.availabilityStatus)
  const tokens = doc.fcmTokens
  const canReceiveAlerts = doc.hasFcmToken === true || (Array.isArray(tokens) && tokens.length > 0)
  const phone = text(doc.phone)
  const email = text(doc.email)
  const ask = toAsk(doc.ask)
  const calls = rollCallsOf(doc)
  return {
    uid,
    name: text(doc.displayName) || 'Unnamed responder',
    agencyId: text(doc.agencyId),
    townId: text(doc.municipalityId),
    availability:
      status === 'available' ? 'available' : status === 'off_duty' ? 'off_duty' : 'busy',
    active: text(doc.accountStatus) === 'active',
    paused: text(doc.accountStatus) === 'suspended',
    canReceiveAlerts,
    // Who answered a question has the app open.
    ...(isUnused(doc, canReceiveAlerts) &&
      !calls.some(({ answer }) => answer) && { isNew: true as const }),
    lastSeenAt: Math.max(
      toMillis(doc.lastSeenAt),
      toMillis(doc.lastTelemetryAt),
      toMillis(doc.updatedAt),
    ),
    skills: skillsOf(doc.specializations),
    photos: toPhotos(doc.photos),
    ...(ask && { ask }),
    ...(calls.length > 0 && { calls }),
    askedBefore: (Array.isArray(doc.askedBefore) ? doc.askedBefore : []).flatMap(
      (one) => toAsk(one) ?? [],
    ),
    ...(phone && { phone }),
    ...(email && { email }),
  }
}

export function toHelpRequest(id: string, doc: Record<string, unknown>): HelpRequest {
  const incident = doc.incident as Record<string, unknown> | undefined
  const lifeSafety = incident?.lifeSafety as LifeSafety | undefined
  const declinedReason = text(doc.declinedReason)
  return {
    id,
    incidentId: text(doc.reportId),
    townId: text(doc.requestedByMunicipality),
    agencyId: text(doc.targetAgencyId),
    status: text(doc.status),
    message: text(doc.message),
    createdAt: toMillis(doc.createdAt),
    expiresAt: toMillis(doc.expiresAt),
    ...(declinedReason && { declinedReason }),
    ...(doc.respondedAt != null && { answeredAt: toMillis(doc.respondedAt) }),
    ...(doc.handledAt != null && { handledAt: toMillis(doc.handledAt) }),
    ...(incident && {
      incident: {
        ...toWhat(incident, lifeSafety),
        description: text(incident.description),
        reportedAt: toMillis(incident.submittedAt),
        ...(lifeSafety && { lifeSafety }),
      },
    }),
  }
}

/** A request nobody answered in time cannot be accepted any more. */
export function requestState(request: HelpRequest, now: number): string {
  const isOver = request.expiresAt <= now && request.unheard !== 'checking'
  return request.status === 'pending' && isOver ? 'expired' : request.status
}

// --------------------------------------------------------------- grouping ---

/** How far along an incident is. */
export type Stage = 'check' | 'send' | 'moving' | 'close' | 'done'

export const OPEN_STATUSES = [
  'new',
  'awaiting_verify',
  'verified',
  'reopened',
  'assigned',
  'acknowledged',
  'en_route',
  'on_scene',
  'resolved',
]
export const DONE_STATUSES = [
  'closed',
  'cancelled',
  'cancelled_false_report',
  'merged_as_duplicate',
  'rejected',
]

export function stageOf(incident: Pick<Incident, 'status'>, teams: Team[]): Stage {
  if (incident.status === 'new' || incident.status === 'awaiting_verify') return 'check'
  if (incident.status === 'resolved') return 'close'
  if (DONE_STATUSES.includes(incident.status)) return 'done'
  return teams.some(isWorking) ? 'moving' : 'send'
}

function dangerRank({ lifeSafety, partial, severity }: Incident): number {
  // Not known yet, so it must not sink below what is known to be small.
  if (partial) return 6
  const lives = lifeSafety?.trapped ? 0 : lifeSafety?.injured ? 1 : 2
  return lives * 3 + { high: 0, medium: 1, low: 2 }[severity]
}

/** Trapped, then injured, then severity, then what is `urgent`, then whoever has waited longest. */
export function byDanger(
  a: Incident,
  b: Incident,
  isUrgent: (incident: Incident) => boolean = () => false,
): number {
  return (
    dangerRank(a) - dangerRank(b) ||
    Number(isUrgent(b)) - Number(isUrgent(a)) ||
    a.reportedAt - b.reportedAt
  )
}

export const isLifeAtRisk = (incident: Pick<Incident, 'lifeSafety'>) =>
  Boolean(incident.lifeSafety?.trapped) || Boolean(incident.lifeSafety?.injured)

const MINUTE = 60_000

// ------------------------------------------------------------ duplicates ---

/** Same kind of problem, close by, around the same time. Only a suggestion. */
export function likelySame(incident: Incident, others: Incident[]): Incident[] {
  const here = incident.place
  // A pin on the caller or on the middle of the town says nothing about "close by".
  if (!here || incident.doubt) return []
  return others.filter(
    (other) =>
      other.id !== incident.id &&
      other.type === incident.type &&
      other.townId === incident.townId &&
      OPEN_STATUSES.includes(other.status) &&
      Math.abs(other.reportedAt - incident.reportedAt) <= 120 * MINUTE &&
      other.place !== undefined &&
      !other.doubt &&
      kmBetween(here, other.place) <= 0.5,
  )
}

/**
 * The report that stays, first, when several become one: the one a team is already going
 * to, else the one with the most danger. The other ones' pages close.
 */
export function keepFirst(reports: Incident[], teamsOn: (id: string) => Team[]): Incident[] {
  const hasTeam = (one: Incident) => Number(teamsOn(one.id).some(isWorking))
  return [...reports].sort((a, b) => hasTeam(b) - hasTeam(a) || byDanger(a, b))
}

/** What the joined incident will say about the people, before anything is joined. */
export function worstOf(reports: Incident[]): Pick<Incident, 'lifeSafety'> {
  const lives = reports.flatMap(({ lifeSafety }) => lifeSafety ?? [])
  if (lives.length === 0) return {}
  const most = Math.max(0, ...lives.map(({ peopleNeedingHelp = 0 }) => peopleNeedingHelp))
  return {
    lifeSafety: {
      trapped: lives.some(({ trapped }) => trapped),
      injured: lives.some(({ injured }) => injured),
      ...(most > 0 && { peopleNeedingHelp: most }),
    },
  }
}

const pinOf = ({ place, doubt }: Incident) => ({ place, doubt: doubt !== undefined })

/**
 * The places to choose from before `gone` is joined into `keep`, or none when
 * there is nothing to ask. A neighbour's good pin is not where the trapped
 * family is, so only a person can say that it is. The server has the same rule
 * and leaves the place in doubt when nobody answers.
 */
export function placesToChoose(keep: Incident, gone: Incident[]): Incident[] {
  const inDanger = gone.filter(isLifeAtRisk)
  const isSettled = !keep.doubt && inDanger.every((one) => isOnePlace(pinOf(keep), pinOf(one)))
  if (isSettled) return []
  // One line for each place, from the caller who told of people in danger.
  return [keep, ...inDanger, ...gone]
    .filter(({ place, doubt }) => place && !doubt)
    .reduce<
      Incident[]
    >((places, one) => (places.some((other) => isOnePlace(pinOf(other), pinOf(one))) ? places : [...places, one]), [])
}

/**
 * The look-alikes to tick before anyone looks: never two with people in danger,
 * because joining them would hide one group of people.
 */
export function safeToJoin(incident: Incident, likely: Incident[]): Incident[] {
  let danger = isLifeAtRisk(incident)
  return likely.filter((other) => {
    if (!isLifeAtRisk(other)) return true
    if (danger) return false
    danger = true
    return true
  })
}

/**
 * Folds reports that look the same under the most dangerous one, so forty
 * reports about one flood do not bury the fire. A report with people trapped or
 * hurt always keeps its own card: nearby houses are not the same people.
 */
export function foldSame(sorted: Incident[]): { first: Incident; same: Incident[] }[] {
  const folded = new Set<string>()
  return sorted.flatMap((first) => {
    if (folded.has(first.id)) return []
    const same = likelySame(first, sorted).filter(
      (other) => !folded.has(other.id) && !isLifeAtRisk(other) && byDanger(first, other) <= 0,
    )
    for (const other of [first, ...same]) folded.add(other.id)
    return [{ first, same }]
  })
}

// ----------------------------------------------------------- who to send ---

const FIRE = ['BFP']
const POLICE = ['PNP']
const RESCUE = ['MDRRMO']

// In the Philippines fires go to BFP and crimes to PNP; MDRRMO covers rescue
// and medical, and everything nobody else owns.
const BEST_AGENCIES: Record<string, string[]> = {
  fire: FIRE,
  security: POLICE,
  accident: [...RESCUE, ...POLICE],
  medical: RESCUE,
  flood: [...RESCUE, ...FIRE],
  landslide: [...RESCUE, ...FIRE],
  structural: [...FIRE, ...RESCUE],
  earthquake: [...RESCUE, ...FIRE],
  typhoon: RESCUE,
  storm_surge: [...RESCUE, 'PCG'],
}

export function agencyCode(agency: Agency | undefined, agencyId: string): string {
  if (agencyId.toLowerCase().includes('mdrrmo')) return 'MDRRMO'
  if (agency && agency.code !== 'OTHER') return agency.code.replaceAll('_', ' ')
  return agency?.name ?? agencyId.toUpperCase()
}

function bestAgencies(type: string): string[] {
  return BEST_AGENCIES[type] ?? RESCUE
}

const MORE_PEOPLE = 'More people'
const AMBULANCE = 'Ambulance'
const BOAT_OR_TOOLS = 'Rescue boat or tools'
/** Who may bring what a team asks for, by the words of the buttons in their app. */
const BRINGS: Partial<Record<string, string[]>> = {
  [AMBULANCE]: RESCUE,
  Firefighters: FIRE,
  Police: POLICE,
  [BOAT_OR_TOOLS]: RESCUE,
}
const isAnyone = (need: string | undefined) => need === undefined || need === MORE_PEOPLE

/** Nobody, when a team wrote in its own words what it needs. A person has to read that. */
export function rightAgencies(type: string, need: string | undefined): string[] {
  return isAnyone(need) ? bestAgencies(type) : (BRINGS[need] ?? [])
}

/** Who knows how to use what a team asks for. They may still come without it. */
const SKILLED_WITH: Partial<Record<string, Skill[]>> = {
  [AMBULANCE]: ['medical'],
  [BOAT_OR_TOOLS]: ['water', 'tools'],
}

/**
 * Every fire officer is a firefighter. Not everyone at a rescue office has the
 * ambulance or the boat, and no account says who does.
 */
function surelyBrings(need: string | undefined, code: string): boolean {
  if (isAnyone(need)) return true
  return !RESCUE.includes(code) && rightAgencies('', need).includes(code)
}

export interface Choice {
  responder: Responder
  code: string
  km?: number
  /** Whose job this kind of incident is. */
  fits: boolean
  /** Their office says that they can do what is needed here. */
  canDoIt: boolean
  /** A team asked for something, and it is not known that this person brings it. */
  offNeed?: true
  /** How they answered when they were asked for this same incident. */
  before?: string
  /** They work in the town where it happened. */
  local: boolean
  /**
   * Near the straight way there, or near the place while nobody knows where they are: worth
   * asking about, and no reason not to send them.
   */
  closedRoads?: { near: 'way' | 'place'; names: string[] }
  /** The closest of everyone whose place is known. */
  nearest: boolean
}

const RECENT = 30 * MINUTE
// Without a distance, someone from the same town is taken to be near and
// someone from another town to be far.
const LOCAL_KM = 6
const AWAY_KM = 30
// Only a call may find them: worth trying after someone who is known to be near.
const OUT_OF_REACH = 25
/** How much farther away somebody may be who knows how to do this. */
const SKILLED_KM = 5

const canDo = ({ skills }: Responder, type: string, need: string | undefined): boolean => {
  const wanted = isAnyone(need) ? SKILLED_FOR[type] : SKILLED_WITH[need]
  return skills.some((one) => wanted?.includes(one))
}

/** Who knows how to do it counts like the right agency, whatever it says on their shirt. */
function agencyScore({ code, canDoIt }: Choice, order: string[]): number {
  if (canDoIt) return -SKILLED_KM
  const rank = order.indexOf(code)
  return rank === -1 ? 40 : rank * 8
}

function choiceScore(choice: Choice, order: string[], now: number, isSure: boolean): number {
  // Without a sure pin nobody has a distance, which says nothing about their phone.
  const outOfReach = isSure && choice.km === undefined && !choice.responder.canReceiveAlerts
  return (
    agencyScore(choice, order) +
    (choice.km ?? (choice.local ? LOCAL_KM : AWAY_KM)) +
    (choice.responder.canReceiveAlerts ? 0 : 25) +
    (outOfReach ? OUT_OF_REACH : 0) +
    (now - choice.responder.lastSeenAt > RECENT ? 4 : 0)
  )
}

/** Whoever surely brings it, then whoever knows how to use it, then whoever may, then the rest. */
function byNeed({ offNeed, canDoIt, fits }: Choice): number {
  if (!offNeed) return 0
  if (canDoIt) return 1
  return fits ? 2 : 3
}

/** Their own call for help: what they said, and when. */
export const cryOf = ({ calls = [] }: Responder): RollCall | undefined =>
  calls.find(isCallingForHelp)

/** On duty, and not somebody who needs help. Whoever is on an incident has to be left out too. */
export const canBeSent = (person: Responder): boolean =>
  person.active && person.availability === 'available' && !cryOf(person)

/**
 * Who can go, best first: the right agency, then distance, then whether the
 * alert will reach their phone. Anyone already on a call is left out.
 */
export function rankChoices(input: {
  incident: Pick<Incident, 'type' | 'id' | 'place' | 'doubt' | 'townId'>
  responders: Responder[]
  teams: Team[]
  agencies: Map<string, Agency>
  places: Map<string, Place>
  now: number
  /** What a team on this incident asked for. */
  need?: string | undefined
}): Choice[] {
  const { incident, responders, teams, agencies, places, now, need } = input
  const busy = new Set(teams.filter(isWorking).map((team) => team.responderUid))
  const before = new Map(
    teams
      .filter((team) => team.incidentId === incident.id && (fellThrough(team) || team.wentSilent))
      .map((team) => [team.responderUid, team.wentSilent ? 'timed_out' : team.status]),
  )
  const order = rightAgencies(incident.type, need)
  const isSure = incident.place !== undefined && !incident.doubt
  const choices = responders
    .filter((r) => canBeSent(r) && !busy.has(r.uid))
    .map((responder): Choice => {
      const code = agencyCode(agencies.get(responder.agencyId), responder.agencyId)
      const where = places.get(responder.uid)
      const earlier = before.get(responder.uid)
      return {
        responder,
        code,
        fits: order.includes(code),
        canDoIt: canDo(responder, incident.type, need),
        ...(!surelyBrings(need, code) && { offNeed: true as const }),
        local: responder.townId === incident.townId,
        nearest: false,
        // Distance to a pin that may be wrong would be a made-up number.
        ...(incident.place && isSure && where && { km: kmBetween(incident.place, where) }),
        ...(earlier !== undefined && { before: earlier }),
      }
    })
  const closest = Math.min(...choices.map(({ km }) => km ?? Infinity))
  return choices
    .map((choice) => ({ ...choice, nearest: choice.km === closest }))
    .sort(
      (a, b) =>
        // Whoever has not been tried yet comes first, however far they are.
        Number(a.before !== undefined) - Number(b.before !== undefined) ||
        (isAnyone(need) ? 0 : byNeed(a) - byNeed(b)) ||
        choiceScore(a, order, now, isSure) - choiceScore(b, order, now, isSure),
    )
}

/**
 * Who is ticked before anyone looks. Nobody, when the first in the list may be
 * hours away, has already said no, or may not bring what a team asked for.
 */
export function safeToSuggest(choices: Choice[]): string | undefined {
  const top = choices[0]
  if (!top || top.before || top.offNeed || (top.km === undefined && !top.local)) return undefined
  return top.responder.uid
}
