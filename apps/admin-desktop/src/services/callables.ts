import { httpsCallable } from 'firebase/functions'
import { functions } from '../app/firebase'
import type { OfficesSeen } from '../data/useOfficeSeen'
import type { Kind } from '../lib/kinds'
import type { HistoryLine } from '../lib/history'
import type { OfficeRole } from '../lib/offices'
import type {
  CitizenAsk,
  ProvinceNeed,
  WordsToAll,
  ReadyAsk,
  RollCallKind,
  RollCallWho,
  ShiftNote,
  Skill,
  StopReason,
} from '@bantayog/shared-validators'
import type { ReportStatus, DispatchStatus } from '@bantayog/shared-types'
import type {
  ClosedRoadInput,
  ShelterInput,
  TownNumberInput,
  UpdateMunicipalityContactInput,
  UpdateMunicipalityContactOutput,
} from '@bantayog/shared-validators'

export type IdempotencyKey = string

// A lost connection should not hold the screen for the default 70 seconds.
const GIVE_UP_MS = 20_000

export type CancelDispatchReason =
  | 'responder_unavailable'
  | 'duplicate_report'
  | 'admin_error'
  | 'citizen_withdrew'

type AvailabilityStatus = 'available' | 'unavailable' | 'off_duty'

/** Build a callable wrapper: `callable<Payload, Return>('functionName')` */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- P is the caller's contract
function callable<P, R>(name: string) {
  return (payload: P) =>
    httpsCallable<P, R>(functions, name, { timeout: GIVE_UP_MS })(payload).then((r) => r.data)
}

/** One account, by its id. */
interface AccountInput {
  uid: string
  idempotencyKey: IdempotencyKey
}

// Backend-only operations (erasure, retention, ...) have no frontend
// wrapper by design; see docs/runbooks/pilot-demo.md#backend-only-operations.
/** A ready question, or words of our own. */
/** What they told the office in a call, or that nobody picked up. */
export type SaidByPhone = 'yes' | 'no' | 'unknown' | 'no_pick_up' | 'undo'

/** To everybody who waits: nobody has to answer it. */
export type SayToAll = { ready: WordsToAll } | { words: string }

export interface WrittenToAll {
  people: number
  /** What they reported. */
  groups: { types: string[]; people: number }[]
  /** Incidents of people who reported by phone call, and cannot read it. */
  called: string[]
  /** It is written, but their phones did not ring. */
  silent: number
  missed: number
}

export type Say = { ready: CitizenAsk } | { words: string; needsAnswer: boolean }

/** What the office says about a post, or does with it. */
export interface WarningChange {
  alertId: string
  message: string
  /** Empty: the whole town. */
  barangays: string[]
  /** Null: nobody knows yet. */
  /** Null: from the moment it was sent. */
  startsAt: number | null
  endsAt: number | null
  tellAgain: boolean
  seenAt: number
}

export type PostChange =
  | { kind: 'verdict'; isTrue: boolean; words: string }
  | { kind: 'no_verdict' | 'keep' }
  | { kind: 'pin'; isPinned: boolean }

export interface PostingBan {
  why: StopReason
  /** Null is until somebody allows it again. */
  days: 1 | 7 | null
}

export interface RollCallInput {
  kind: RollCallKind
  who: RollCallWho
  words: string
  /** One town only. */
  townId?: string
}

/** How many phones, and how many of them stayed silent. */
export interface Rung {
  asked: number
  silent: number
}

/** `seen`: the province knows that the town needs it no more. */
export type TownAnswer = 'helps' | 'cannot' | 'seen'

export const callables = {
  rollCall: callable<RollCallInput & { idempotencyKey: IdempotencyKey }, Rung>('rollCall'),
  ringAgain: callable<{ callId: string; idempotencyKey: IdempotencyKey }, Rung>('ringAgain'),
  settleRollCall: callable<
    { responderUid: string; idempotencyKey: IdempotencyKey },
    { status: 'settled' }
  >('settleRollCall'),
  postAsOffice: callable<
    { where: string; words: string; isPinned: boolean; idempotencyKey: IdempotencyKey },
    { postId: string }
  >('postAsOffice'),
  judgePost: callable<
    { postId: string; change: PostChange; idempotencyKey: IdempotencyKey },
    { postId: string }
  >('judgePost'),
  stopPosting: callable<
    {
      postId: string
      stop: PostingBan | null
      where?: string
      idempotencyKey: IdempotencyKey
    },
    { until: number | null }
  >('stopPosting'),
  suspendResponder: callable<
    { uid: string; idempotencyKey: IdempotencyKey },
    { uid: string; status: 'suspended' }
  >('suspendResponder'),
  revokeResponder: callable<
    { uid: string; idempotencyKey: IdempotencyKey },
    { uid: string; status: 'revoked' }
  >('revokeResponder'),
  reinstateResponder: callable<
    { uid: string; idempotencyKey: IdempotencyKey },
    { uid: string; status: 'active' }
  >('reinstateResponder'),
  bulkAvailabilityOverride: callable<
    { uids: string[]; status: AvailabilityStatus; idempotencyKey: IdempotencyKey },
    { updated: number; skipped: number; skippedUids: string[] }
  >('bulkAvailabilityOverride'),
  verifyReport: callable<
    { reportId: string; idempotencyKey: IdempotencyKey; scrubbedDescription?: string },
    { status: ReportStatus; reportId: string }
  >('verifyReport'),
  rejectReport: callable<
    {
      reportId: string
      reason: 'obviously_false' | 'duplicate' | 'test_submission' | 'insufficient_detail'
      notes?: string
      idempotencyKey: IdempotencyKey
    },
    { status: ReportStatus; reportId: string }
  >('rejectReport'),
  closeReport: callable<
    { reportId: string; idempotencyKey: IdempotencyKey; closureSummary?: string },
    { reportId: string; status: 'closed' }
  >('closeReport'),
  reopenReport: callable<
    { reportId: string; reason: string; idempotencyKey: IdempotencyKey },
    { reportId: string; status: 'reopened' | 'new' }
  >('reopenReport'),
  writeToCitizen: callable<
    {
      reportId: string
      say: Say | 'called' | null
      readUpTo: number
      idempotencyKey: IdempotencyKey
    },
    { hasRung: boolean }
  >('writeToCitizen'),
  writeToWaiting: callable<
    {
      townId: string
      barangay?: string
      /** Null only counts them. */
      say: SayToAll | null
      idempotencyKey: IdempotencyKey
    },
    WrittenToAll
  >('writeToWaiting'),
  // Backend core returns expected domain failures as data; transport/auth failures still reject.
  mergeDuplicates: callable<
    {
      primaryReportId: string
      duplicateReportIds: string[]
      placeFrom?: string
      idempotencyKey: IdempotencyKey
    },
    { success: true; mergedCount: number } | { success: false; errorCode: string }
  >('mergeDuplicates'),
  unpublishReport: callable<
    {
      reportId: string
      reason:
        | 'sensitive_content'
        | 'privacy_request'
        | 'false_or_misleading'
        | 'legal_request'
        | 'other'
      notes?: string
      idempotencyKey: IdempotencyKey
    },
    { visibilityClass: 'internal'; reportId: string }
  >('unpublishReport'),
  setCitizenContentVisibility: callable<
    {
      surface: 'feed' | 'alerts'
      contentId: string
      visibility: 'public' | 'internal'
      reason:
        | 'sensitive_content'
        | 'privacy_request'
        | 'false_or_misleading'
        | 'legal_request'
        | 'other'
      idempotencyKey: IdempotencyKey
    },
    { surface: 'feed' | 'alerts'; contentId: string; visibility: 'public' | 'internal' }
  >('setCitizenContentVisibility'),
  dispatchResponder: callable<
    {
      reportId: string
      responderUid: string
      /** An agency may only send people when a town asked for them. */
      requestId?: string
      idempotencyKey: IdempotencyKey
    },
    { dispatchId: string; status: DispatchStatus; reportId: string }
  >('dispatchResponder'),
  requestAgencyHelp: callable<
    { reportId: string; agencyId: string; message?: string; idempotencyKey: IdempotencyKey },
    { requestId: string }
  >('requestAgencyHelp'),
  declineAgencyHelp: callable<
    { requestId: string; reason: string; idempotencyKey: IdempotencyKey },
    { requestId: string }
  >('declineAgencyHelp'),
  withdrawAgencyHelp: callable<
    { requestId: string; idempotencyKey: IdempotencyKey },
    { requestId: string }
  >('withdrawAgencyHelp'),
  markHandled: callable<
    { id: string; idempotencyKey: IdempotencyKey } & (
      | { kind: 'team' | 'request' }
      | { kind: 'told'; newsAt: number }
      | { kind: 'heard'; toldAt: number }
    ),
    { id: string }
  >('markHandled'),
  answerSos: callable<
    {
      dispatchId: string
      outcome: 'seen' | 'safe' | 'help_there'
      sosAt?: number
      idempotencyKey: IdempotencyKey
    },
    { dispatchId: string }
  >('answerSos'),
  separateReport: callable<
    { reportId: string; idempotencyKey: IdempotencyKey },
    { reportId: string; status: 'new' }
  >('separateReport'),
  askNearby: callable<
    {
      responderUid: string
      reportId: string
      question: { ready: ReadyAsk } | { words: string }
      idempotencyKey: IdempotencyKey
    },
    { askId: string; hasRung: boolean }
  >('askNearby'),
  watchCamera: callable<
    { dispatchId: string; watchId: string; offer?: string },
    { iceServers: RTCIceServer[] }
  >('watchCamera'),
  teamPhoto: callable<{ photoId: string }, { mimeType: string; data: string }>('teamPhoto'),
  setIncidentPlace: callable<
    {
      reportId: string
      landmark?: string
      location?: { lat: number; lng: number }
      /** Instead: the change to take back. */
      putBack?: string
      /** With that: the last change that was on the screen. */
      seen?: string
      idempotencyKey: IdempotencyKey
    },
    { reportId: string; eventId: string }
  >('setIncidentPlace'),
  logCall: callable<
    {
      municipalityId: string
      reportType: Kind
      severity: 'low' | 'medium' | 'high'
      description: string
      location?: { lat: number; lng: number }
      landmark?: string
      barangayId?: string
      callerPhone?: string
      trapped: boolean
      hurt: boolean
      people?: number
      idempotencyKey: IdempotencyKey
    },
    { reportId: string }
  >('logCall'),
  correctIncident: callable<
    {
      reportId: string
      reportType: Kind
      severity: 'low' | 'medium' | 'high'
      /** Only what is different. What is left out stays as it is. */
      people?: { trapped?: boolean; hurt?: boolean; count?: number | null }
      idempotencyKey: IdempotencyKey
    },
    { reportId: string }
  >('correctIncident'),
  setCallerNumber: callable<
    { reportId: string; phone: string | null; idempotencyKey: IdempotencyKey },
    { reportId: string }
  >('setCallerNumber'),
  updateTeam: callable<
    {
      dispatchId: string
      to: 'accepted' | 'en_route' | 'on_scene' | 'resolved' | 'needs_help' | 'cannot'
      summary?: string
      reason?: string
      idempotencyKey: IdempotencyKey
    },
    { dispatchId: string }
  >('updateTeam'),
  changeAlert: callable<
    WarningChange & { idempotencyKey: IdempotencyKey },
    { alertId: string; rang?: boolean; phones?: number }
  >('changeAlert'),
  endAlert: callable<
    { alertId: string; message?: string },
    { alertId: string; rang?: boolean; phones?: number }
  >('endAlert'),
  approveErasureRequest: callable<{ erasureRequestId: string; approved: boolean }, null>(
    'approveErasureRequest',
  ),
  setErasureLegalHold: callable<{ erasureRequestId: string; hold: boolean; reason: string }, null>(
    'setErasureLegalHold',
  ),
  incidentHistory: callable<{ reportId: string }, { lines: HistoryLine[] }>('incidentHistory'),
  theySaid: callable<
    { reportId: string; said: SaidByPhone; idempotencyKey: IdempotencyKey },
    { reportId: string }
  >('theySaid'),
  askProvince: callable<
    { reportId: string; idempotencyKey: IdempotencyKey } & (
      | { need: ProvinceNeed }
      | { dropAskedAt: number }
    ),
    { reportId: string }
  >('askProvince'),
  answerTown: callable<
    {
      reportId: string
      answer: TownAnswer
      askedAt: number
      idempotencyKey: IdempotencyKey
    },
    { reportId: string }
  >('answerTown'),
  phonesReady: callable<Record<string, never>, { towns: Record<string, number>; anywhere: number }>(
    'phonesReady',
  ),
  officeSeen: callable<Record<string, never>, OfficesSeen & { notes?: ShiftNote[] }>('officeSeen'),
  shiftNote: callable<
    ({ kind: 'leave'; words: string } | { kind: 'got_it'; noteId: string }) & {
      idempotencyKey: IdempotencyKey
    },
    { notes: ShiftNote[] }
  >('shiftNote'),
  cancelDispatch: callable<
    { dispatchId: string; reason: CancelDispatchReason; idempotencyKey: IdempotencyKey },
    { dispatchId: string; status: DispatchStatus }
  >('cancelDispatch'),
  declareAlert: callable<
    {
      hazardType: string
      affectedMunicipalityIds: string[]
      message: string
      reportId?: string
      effectiveFrom?: number
      effectiveUntil?: number
      expectedResolutionAt?: number
      affectedSectors?: string[]
      affectedBarangayIds?: string[]
      roadName?: string
    },
    { alertId: string; rang?: boolean; phones?: number }
  >('declareAlert'),
  updateMunicipalityContact: callable<
    UpdateMunicipalityContactInput,
    UpdateMunicipalityContactOutput
  >('updateMunicipalityContact'),
  changeTownHelp: callable<
    {
      municipalityId: string
      id?: string
      seenAt?: number
      idempotencyKey: IdempotencyKey
    } & (
      | { list: 'shelters'; entry: ShelterInput | null }
      | { list: 'numbers'; entry: TownNumberInput | null }
      | { list: 'roads'; entry: ClosedRoadInput | null }
    ),
    { id: string }
  >('changeTownHelp'),
  createResponder: callable<
    {
      displayName: string
      email: string
      phone: string
      agencyId: string
      municipalityId?: string
      specializations?: Skill[]
      idempotencyKey: IdempotencyKey
    },
    { uid: string }
  >('createResponder'),
  createUser: callable<
    {
      displayName: string
      email: string
      phone: string
      role: OfficeRole
      municipalityId?: string
      agencyId?: string
      idempotencyKey: IdempotencyKey
    },
    { uid: string }
  >('createUser'),
  updateAccount: callable<
    {
      uid: string
      displayName?: string
      email?: string
      phone?: string
      municipalityId?: string
      agencyId?: string
      specializations?: Skill[]
      idempotencyKey: IdempotencyKey
    },
    { uid: string; isSignedOut: boolean }
  >('updateAccount'),
  suspendUser: callable<AccountInput, unknown>('suspendUser'),
  reinstateUser: callable<AccountInput, unknown>('reinstateUser'),
  revokeUser: callable<AccountInput, unknown>('revokeUser'),
  resetUserTotp: callable<AccountInput, { wasOn: boolean }>('resetUserTotp'),
  saveAgency: callable<
    {
      agencyId?: string
      displayName: string
      shortCode: 'BFP' | 'PNP' | 'PCG' | 'RED_CROSS' | 'DPWH' | 'OTHER'
      municipalityId?: string
      /** Empty takes it away. */
      contactPhone?: string
      idempotencyKey: IdempotencyKey
    },
    { agencyId: string }
  >('saveAgency'),
  escalateDispatch: callable<
    {
      dispatchId: string
      newResponderUid: string
      idempotencyKey: string
      forceOverride?: boolean
    },
    { dispatchId: string; status: DispatchStatus; reportId: string; fcmResult: string }
  >('escalateDispatch'),
}
