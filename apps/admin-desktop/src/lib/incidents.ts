import type { DispatchLifeSafety } from '@bantayog/shared-validators'
import { lifeSafetyFromTriage } from '@bantayog/shared-validators'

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

export interface Incident {
  id: string
  type: string
  severity: Severity
  status: string
  townId: string
  town: string
  barangay: string
  description: string
  reportedAt: number
  place?: Place
  isPublic: boolean
  lifeSafety?: LifeSafety
}

export type TeamStatus =
  | 'pending'
  | 'accepted'
  | 'acknowledged'
  | 'en_route'
  | 'on_scene'
  | 'resolved'
  | 'declined'
  | 'needs_admin'
  | 'escalated'
  | 'unable_to_complete'
  | 'timed_out'
  | 'cancelled'

export interface Team {
  dispatchId: string
  incidentId: string
  status: string
  responderUid: string
  agencyId: string
  sentAt: number
  answerBy: number
  /** False when the alert could not reach the phone. */
  alertReached: boolean
  note?: string
  /** The responder pressed SOS: they are in danger themselves. */
  sosAt?: number
  backupAt?: number
  backupReason?: string
  /** What and where, for agencies that cannot read the report itself. */
  incident?: { type: string; severity: Severity; town: string; barangay: string }
  lifeSafety?: LifeSafety
}

export type Availability = 'available' | 'busy' | 'off_duty'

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
  lastSeenAt: number
  phone?: string
  skills: string[]
}

export interface Agency {
  id: string
  name: string
  code: string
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
  incident?: Omit<Incident, 'status' | 'isPublic' | 'id' | 'townId'>
}

const WORKING = ['pending', 'accepted', 'acknowledged', 'en_route', 'on_scene', 'escalated']
const NO_ANSWER = ['declined', 'needs_admin', 'unable_to_complete', 'timed_out']

export const isWorking = (team: Pick<Team, 'status'>) => WORKING.includes(team.status)
export const isWaitingForAnswer = (team: Pick<Team, 'status'>) =>
  team.status === 'pending' || team.status === 'escalated'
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

export function toSeverity(value: unknown): Severity {
  return value === 'high' || value === 'medium' ? value : 'low'
}

function toPlace(value: unknown): Place | undefined {
  const { lat, lng } = (value ?? {}) as { lat?: unknown; lng?: unknown }
  if (typeof lat !== 'number' || typeof lng !== 'number') return undefined
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : undefined
}

export function toIncident(id: string, doc: Record<string, unknown>, triage?: unknown): Incident {
  const place = toPlace(doc.publicLocation)
  const lifeSafety = lifeSafetyFromTriage(triage)
  return {
    id,
    type: text(doc.reportType) || 'other',
    severity: toSeverity(doc.severity),
    status: text(doc.status),
    townId: text(doc.municipalityId),
    town: text(doc.municipalityLabel) || text(doc.municipalityId),
    barangay: text(doc.barangayId),
    description: text(doc.description),
    reportedAt: toMillis(doc.submittedAt ?? doc.createdAt),
    isPublic: doc.visibilityClass === 'public_alertable',
    ...(place && { place }),
    ...(lifeSafety && { lifeSafety }),
  }
}

export function toTeam(dispatchId: string, doc: Record<string, unknown>): Team {
  const assignedTo = (doc.assignedTo ?? {}) as Record<string, unknown>
  const incident = doc.incident as Record<string, unknown> | undefined
  const note =
    text(doc.resolutionSummary) ||
    text(doc.unableToCompleteReason) ||
    text(doc.declineReason) ||
    text(doc.cancelReason)
  return {
    dispatchId,
    incidentId: text(doc.reportId),
    status: text(doc.status),
    responderUid: text(assignedTo.uid),
    agencyId: text(assignedTo.agencyId),
    sentAt: toMillis(doc.dispatchedAt),
    answerBy: toMillis(doc.acknowledgementDeadlineAt),
    alertReached: doc.fcmResult !== 'no_token' && doc.fcmResult !== 'network_error',
    ...(note && { note }),
    ...(doc.sosTriggeredAt != null && { sosAt: toMillis(doc.sosTriggeredAt) }),
    ...(doc.backupRequestedAt != null && {
      backupAt: toMillis(doc.backupRequestedAt),
      backupReason: text(doc.backupReason),
    }),
    ...(incident && {
      incident: {
        type: text(incident.reportType) || 'other',
        severity: toSeverity(incident.severity),
        town: text(incident.municipalityLabel),
        barangay: text(incident.barangayId),
      },
    }),
    ...(doc.lifeSafety !== undefined && { lifeSafety: doc.lifeSafety as LifeSafety }),
  }
}

export function toResponder(uid: string, doc: Record<string, unknown>): Responder {
  const status = text(doc.availabilityStatus)
  const tokens = doc.fcmTokens
  const phone = text(doc.phone)
  const skills = Array.isArray(doc.specializations) ? doc.specializations.map(text) : []
  return {
    uid,
    name: text(doc.displayName) || 'Unnamed responder',
    agencyId: text(doc.agencyId),
    townId: text(doc.municipalityId),
    availability:
      status === 'available' ? 'available' : status === 'off_duty' ? 'off_duty' : 'busy',
    active: text(doc.accountStatus) === 'active',
    paused: text(doc.accountStatus) === 'suspended',
    canReceiveAlerts: doc.hasFcmToken === true || (Array.isArray(tokens) && tokens.length > 0),
    lastSeenAt: Math.max(
      toMillis(doc.lastSeenAt),
      toMillis(doc.lastTelemetryAt),
      toMillis(doc.updatedAt),
    ),
    skills: skills.filter(Boolean),
    ...(phone && { phone }),
  }
}

export function toHelpRequest(id: string, doc: Record<string, unknown>): HelpRequest {
  const incident = doc.incident as Record<string, unknown> | undefined
  const place = toPlace(incident?.location)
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
    ...(incident && {
      incident: {
        type: text(incident.reportType) || 'other',
        severity: toSeverity(incident.severity),
        town: text(incident.municipalityLabel),
        barangay: text(incident.barangayId),
        description: text(incident.description),
        reportedAt: toMillis(incident.submittedAt),
        ...(place && { place }),
        ...(incident.lifeSafety !== undefined && {
          lifeSafety: incident.lifeSafety as LifeSafety,
        }),
      },
    }),
  }
}

/** A request nobody answered in time cannot be accepted any more. */
export function requestState(request: HelpRequest, now: number): string {
  return request.status === 'pending' && request.expiresAt <= now ? 'expired' : request.status
}

// --------------------------------------------------------------- grouping ---

export type Group = 'check' | 'send' | 'moving' | 'close' | 'done'

export const GROUPS: { id: Exclude<Group, 'done'>; title: string; hint: string }[] = [
  { id: 'check', title: 'Needs checking', hint: 'New reports. Is it real?' },
  { id: 'send', title: 'Needs a team', hint: 'Real, but nobody is on it yet.' },
  { id: 'moving', title: 'Team working', hint: 'Someone was sent.' },
  { id: 'close', title: 'Ready to close', hint: 'The team says it is finished.' },
]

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

export function groupOf(incident: Incident, teams: Team[]): Group {
  if (incident.status === 'new' || incident.status === 'awaiting_verify') return 'check'
  if (incident.status === 'resolved') return 'close'
  if (DONE_STATUSES.includes(incident.status)) return 'done'
  return teams.some(isWorking) ? 'moving' : 'send'
}

export const hasSos = (team: Team) => team.sosAt !== undefined && isWorking(team)

/** Asked for backup, and nobody has been sent since. */
export function wantsBackup(team: Team, teams: Team[]): boolean {
  const { backupAt } = team
  if (backupAt === undefined || !isWorking(team)) return false
  return !teams.some((other) => isWorking(other) && other.sentAt > backupAt)
}

// Minutes an incident may wait before someone must be told it is stuck.
function patience(incident: Incident): number {
  if (incident.lifeSafety?.trapped || incident.lifeSafety?.injured) return 3
  return { high: 5, medium: 15, low: 60 }[incident.severity]
}

const MINUTE = 60_000

/** What is wrong with the people who were sent, worst first. */
export function teamProblem(teams: Team[], now: number): string | null {
  if (teams.some(hasSos)) return 'Responder pressed SOS'
  if (teams.some((team) => wantsBackup(team, teams))) return 'Team asks for backup'
  const late = teams.some((team) => isWaitingForAnswer(team) && team.answerBy < now)
  return late ? 'No answer from the team' : null
}

/**
 * Why this incident needs a person right now, in words, or null if it does
 * not. The same sentence is shown in the list, the detail and the towns page.
 */
export function problemWith(incident: Incident, teams: Team[], now: number): string | null {
  const group = groupOf(incident, teams)
  if (group === 'moving') return teamProblem(teams, now)
  const waited = Math.floor((now - incident.reportedAt) / MINUTE)
  const tooLong = incident.reportedAt > 0 && waited >= patience(incident)
  if (group === 'send') {
    const last = teams.filter(fellThrough).sort((a, b) => b.sentAt - a.sentAt)[0]
    if (last?.status === 'declined') return 'The team said no'
    if (last?.status === 'unable_to_complete') return 'The team could not finish'
    if (last) return 'Nobody answered'
    return tooLong ? 'No team yet' : null
  }
  return group === 'check' && tooLong ? 'Still not checked' : null
}

function dangerRank(incident: Incident): number {
  if (incident.lifeSafety?.trapped) return 0
  if (incident.lifeSafety?.injured) return 1
  return { high: 2, medium: 3, low: 4 }[incident.severity]
}

/** Trapped, then injured, then severity, then whoever has waited longest. */
export function byDanger(a: Incident, b: Incident): number {
  return dangerRank(a) - dangerRank(b) || a.reportedAt - b.reportedAt
}

export const isLifeAtRisk = (incident: Pick<Incident, 'lifeSafety'>) =>
  Boolean(incident.lifeSafety?.trapped) || Boolean(incident.lifeSafety?.injured)

/** Rings the alarm until someone opens it. */
export const isUrgent = (incident: Incident) =>
  isLifeAtRisk(incident) || incident.severity === 'high'

// The town answers first. The province hears about it when the town has not.
const PROVINCE_GRACE = 5 * MINUTE

/**
 * What rings for this incident. Each reason has its own key, so opening an
 * incident does not silence the next thing that goes wrong with it.
 */
export function alarmKeys(
  incident: Incident,
  teams: Team[],
  now: number,
  level: 'town' | 'province',
): string[] {
  const keys: string[] = []
  const group = groupOf(incident, teams)
  if (level === 'town' && group === 'check' && isUrgent(incident)) keys.push(incident.id)
  const problem = problemWith(incident, teams, level === 'town' ? now : now - PROVINCE_GRACE)
  if (problem && (group === 'moving' || isUrgent(incident))) keys.push(`${incident.id}:${problem}`)
  return keys
}

// ------------------------------------------------------------ duplicates ---

export function kmBetween(a: Place, b: Place): number {
  const rad = Math.PI / 180
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.hypot(x, y) * 6371
}

/** Same kind of problem, close by, around the same time. Only a suggestion. */
export function likelySame(incident: Incident, others: Incident[]): Incident[] {
  const here = incident.place
  if (!here) return []
  return others.filter(
    (other) =>
      other.id !== incident.id &&
      other.type === incident.type &&
      other.townId === incident.townId &&
      OPEN_STATUSES.includes(other.status) &&
      Math.abs(other.reportedAt - incident.reportedAt) <= 120 * MINUTE &&
      other.place !== undefined &&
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

export function bestAgencies(type: string): string[] {
  return BEST_AGENCIES[type] ?? RESCUE
}

export interface Choice {
  responder: Responder
  code: string
  km?: number
  /** Whose job this kind of incident is. */
  fits: boolean
  /** How they answered when they were asked for this same incident. */
  before?: string
}

const RECENT = 30 * MINUTE

function choiceScore(choice: Choice, order: string[], now: number): number {
  const rank = order.indexOf(choice.code)
  return (
    (rank === -1 ? 40 : rank * 8) +
    (choice.km ?? 6) +
    (choice.before ? 60 : 0) +
    (choice.responder.canReceiveAlerts ? 0 : 25) +
    (now - choice.responder.lastSeenAt > RECENT ? 4 : 0)
  )
}

/**
 * Who can go, best first: the right agency, then distance, then whether the
 * alert will reach their phone. Anyone already on a call is left out.
 */
export function rankChoices(input: {
  incident: Pick<Incident, 'type' | 'id' | 'place'>
  responders: Responder[]
  teams: Team[]
  agencies: Map<string, Agency>
  places: Map<string, Place>
  now: number
}): Choice[] {
  const { incident, responders, teams, agencies, places, now } = input
  const busy = new Set(teams.filter(isWorking).map((team) => team.responderUid))
  const before = new Map(
    teams
      .filter((team) => team.incidentId === incident.id && fellThrough(team))
      .map((team) => [team.responderUid, team.status]),
  )
  const order = bestAgencies(incident.type)
  return responders
    .filter((r) => r.active && r.availability === 'available' && !busy.has(r.uid))
    .map((responder): Choice => {
      const code = agencyCode(agencies.get(responder.agencyId), responder.agencyId)
      const where = places.get(responder.uid)
      const earlier = before.get(responder.uid)
      return {
        responder,
        code,
        fits: order.includes(code),
        ...(incident.place && where && { km: kmBetween(incident.place, where) }),
        ...(earlier !== undefined && { before: earlier }),
      }
    })
    .sort((a, b) => choiceScore(a, order, now) - choiceScore(b, order, now))
}
