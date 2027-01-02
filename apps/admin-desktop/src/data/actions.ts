import { collection, getDocsFromServer, query, where } from 'firebase/firestore'
import { sendPasswordResetEmail } from 'firebase/auth'
import type { ProvinceNeed, Skill } from '@bantayog/shared-validators'
import { auth, db } from '../app/firebase'
import {
  callables,
  type CancelDispatchReason,
  type PostChange,
  type PostingBan,
  type IdempotencyKey,
  type Say,
  type SayToAll,
  type RollCallInput,
  type WarningChange,
  type SaidByPhone,
  type TownAnswer,
} from '../services/callables'
import type { Incident, Place, Team } from '../lib/incidents'
import type { Scope } from '../lib/scope'
import { isUnknown } from '../lib/words'
import { DISPATCH_FIELDS, within } from './LiveData'

/**
 * Everything an admin can do to an incident. Each call makes its key once and
 * reuses it when the connection drops, so a retry can never do the same thing
 * twice.
 */

const RETRY_WAITS_MS = [600, 1_800]

async function once<T>(
  call: (key: { idempotencyKey: IdempotencyKey }) => Promise<T>,
  key: { idempotencyKey: IdempotencyKey } = { idempotencyKey: crypto.randomUUID() },
): Promise<T> {
  for (const wait of RETRY_WAITS_MS) {
    try {
      return await call(key)
    } catch (err) {
      if (!isUnknown(err)) throw err
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
  return call(key)
}

const isChecked = (incident: Pick<Incident, 'status'>) =>
  incident.status !== 'new' && incident.status !== 'awaiting_verify'

/** Marks a report as real. `publicText` also puts it on the citizens' map. */
export async function confirmReal(
  incident: Pick<Incident, 'id' | 'status'>,
  publicText?: string,
): Promise<void> {
  if (isChecked(incident)) return
  const check = () =>
    once((key) =>
      callables.verifyReport({
        reportId: incident.id,
        ...(publicText && { scrubbedDescription: publicText }),
        ...key,
      }),
    )
  const { status } = await check()
  // Functions from before the one-step check need a second call.
  if (status === 'awaiting_verify') await check()
}

interface SendResult {
  sent: { uid: string; dispatchId: string }[]
  failed: { uid: string; error: unknown }[]
  /** The answer never came back. Only the server can say if they were sent. */
  unknown: Unanswered[]
}

export interface Unanswered {
  uid: string
  incidentId: string
  idempotencyKey: string
}

/** Sends each person on their own, so one refusal does not stop the others. */
export async function sendTeams(
  incidentId: string,
  uids: string[],
  requestId?: string,
): Promise<SendResult> {
  const result: SendResult = { sent: [], failed: [], unknown: [] }
  for (const uid of uids) {
    const key = { idempotencyKey: crypto.randomUUID() }
    try {
      const { dispatchId } = await once(
        (same) =>
          callables.dispatchResponder({
            reportId: incidentId,
            responderUid: uid,
            ...(requestId && { requestId }),
            ...same,
          }),
        key,
      )
      result.sent.push({ uid, dispatchId })
    } catch (error) {
      if (isUnknown(error)) result.unknown.push({ uid, incidentId, ...key })
      else result.failed.push({ uid, error })
    }
  }
  return result
}

const ASK_AGAIN_MS = 4_000

/**
 * Asks the server whether someone was sent, for as long as it takes to get an
 * answer. A "no" only counts the second time: the first may have been too early.
 */
export async function wasSent(scope: Scope, one: Unanswered): Promise<string | null> {
  for (let noes = 0; noes < 2; ) {
    await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS))
    try {
      const teams = await getDocsFromServer(
        query(
          collection(db, 'dispatches'),
          where('reportId', '==', one.incidentId),
          ...within(scope, DISPATCH_FIELDS),
        ),
      )
      const found = teams.docs.find((d) => d.data().idempotencyKey === one.idempotencyKey)
      if (found) return found.id
      noes += 1
    } catch (err) {
      // Still no connection.
      console.warn('[send] not known yet', err)
    }
  }
  return null
}

/** `sosAt` is the press this is about: they can press again while someone answers. */
export const answerSos = (
  { dispatchId, sosAt }: Pick<Team, 'dispatchId' | 'sosAt'>,
  outcome: 'seen' | 'safe' | 'help_there',
) =>
  once((key) =>
    callables.answerSos({ dispatchId, outcome, ...(sosAt !== undefined && { sosAt }), ...key }),
  )

/** Nobody else is needed for these, so they leave the top of the list. */
export const markHandled = (all: { kind: 'team' | 'request'; id: string }[]) =>
  Promise.all(all.map((one) => once((key) => callables.markHandled({ ...one, ...key }))))

/** Somebody called the team. `newsAt` says which news they were told. */
export const markTold = (dispatchId: string, newsAt: number) =>
  once((key) => callables.markHandled({ kind: 'told', id: dispatchId, newsAt, ...key }))

/** Somebody reacted to what a team told. `toldAt` says which words they had read. */
export const markHeard = (dispatchId: string, toldAt: number) =>
  once((key) => callables.markHandled({ kind: 'heard', id: dispatchId, toldAt, ...key }))

type AskInput = Parameters<typeof callables.askNearby>[0]

/** One question to somebody who is free. The answer comes back on that person. */
export const askNearby = (responderUid: string, reportId: string, question: AskInput['question']) =>
  once((key) => callables.askNearby({ responderUid, reportId, question, ...key }))

/** Without an offer it only asks for the way to the phone. */
export const watchCamera = (dispatchId: string, watchId: string, offer?: string) =>
  callables.watchCamera({ dispatchId, watchId, ...(offer && { offer }) })

/** A photo never changes, so each is read once while the page stays open. */
const teamPhotos = new Map<string, string>()

const GONE = ['functions/not-found', 'functions/permission-denied']

/**
 * The photo itself, for an <img>. No link to it exists that could be passed on.
 * Null: it was deleted, or it is not for this office.
 */
export async function loadTeamPhoto(photoId: string): Promise<string | null> {
  const known = teamPhotos.get(photoId)
  if (known) return known
  try {
    const { mimeType, data } = await callables.teamPhoto({ photoId })
    const photo = `data:${mimeType};base64,${data}`
    teamPhotos.set(photoId, photo)
    return photo
  } catch (err) {
    if (GONE.includes(String((err as { code?: unknown } | null)?.code))) return null
    throw err
  }
}

export const separateReport = (reportId: string) =>
  once((key) => callables.separateReport({ reportId, ...key }))

/** Without `place`, only the words are saved and the pin stays in doubt. */
export const setPlace = (reportId: string, landmark: string, place?: Place) =>
  once((key) =>
    callables.setIncidentPlace({
      reportId,
      landmark: landmark.trim(),
      ...(place && { location: place }),
      ...key,
    }),
  )

/** `seen` is the last change on the screen, so that a later one is never undone unseen. */
export const putPlaceBack = (reportId: string, change: string, seen = change) =>
  once((key) => callables.setIncidentPlace({ reportId, putBack: change, seen, ...key }))

/** Somebody called the office. Gives back the incident it became. */
/** With the same key as last time, a call that was saved already is not saved again. */
export const logCall = (
  call: Omit<Parameters<typeof callables.logCall>[0], 'idempotencyKey'>,
  idempotencyKey: IdempotencyKey,
) => once((key) => callables.logCall({ ...call, ...key }), { idempotencyKey })

export const correctIncident = (
  reportId: string,
  facts: Omit<Parameters<typeof callables.correctIncident>[0], 'reportId' | 'idempotencyKey'>,
) => once((key) => callables.correctIncident({ reportId, ...facts, ...key }))

/** Null takes a wrong number out. */
export const setCallerNumber = (reportId: string, phone: string | null) =>
  once((key) => callables.setCallerNumber({ reportId, phone, ...key }))

export type TeamStep = Parameters<typeof callables.updateTeam>[0]['to']

/** What a team said on the radio: how it ended, what they need, or why they cannot. */
export const updateTeam = (
  dispatchId: string,
  told: Pick<Parameters<typeof callables.updateTeam>[0], 'to' | 'summary' | 'reason'>,
) => once((key) => callables.updateTeam({ dispatchId, ...told, ...key }))

/** Sent twice, the phones still ring once. */
export const changeWarning = (change: WarningChange) =>
  once((key) => callables.changeAlert({ ...change, ...key }))

/** Sent twice, it still ends once and the phones ring once. */
export const endWarning = (alertId: string, message: string) =>
  once(() => callables.endAlert({ alertId, ...(message.trim() && { message: message.trim() }) }))

/** Yes deletes it all. No gives them their account back. */
export const answerDeletion = (erasureRequestId: string, approved: boolean) =>
  callables.approveErasureRequest({ erasureRequestId, approved })

/** Kept, nothing is deleted, also after a yes. Saying it twice changes nothing. */
export const keepForCase = (erasureRequestId: string, hold: boolean, reason: string) =>
  once(() => callables.setErasureLegalHold({ erasureRequestId, hold, reason: reason.trim() }))

export const loadHistory = async (reportId: string) =>
  (await callables.incidentHistory({ reportId })).lines

export const stopTeam = (dispatchId: string, reason: CancelDispatchReason = 'admin_error') =>
  once((key) => callables.cancelDispatch({ dispatchId, reason, ...key }))

export const replaceTeam = (team: Pick<Team, 'dispatchId'>, newResponderUid: string) =>
  once((key) =>
    callables.escalateDispatch({ dispatchId: team.dispatchId, newResponderUid, ...key }),
  )

export const askAgency = (incidentId: string, agencyId: string, message: string) =>
  once((key) =>
    callables.requestAgencyHelp({
      reportId: incidentId,
      agencyId,
      ...(message.trim() && { message: message.trim() }),
      ...key,
    }),
  )

/** Asked by mistake, or not needed any more. */
export const takeBackRequest = (requestId: string) =>
  once((key) => callables.withdrawAgencyHelp({ requestId, ...key }))

export const declineRequest = (requestId: string, reason: string) =>
  once((key) => callables.declineAgencyHelp({ requestId, reason, ...key }))

export type NotRealReason = 'obviously_false' | 'test_submission' | 'insufficient_detail'

export const markNotReal = (reportId: string, reason: NotRealReason) =>
  once((key) => callables.rejectReport({ reportId, reason, ...key }))

/** `placeFrom`: the report whose pin is right for everyone, if somebody knows. */
export async function joinReports(
  keep: string,
  duplicates: string[],
  placeFrom?: string,
): Promise<void> {
  const result = await once((key) =>
    callables.mergeDuplicates({
      primaryReportId: keep,
      duplicateReportIds: duplicates,
      ...(placeFrom && { placeFrom }),
      ...key,
    }),
  )
  if (!result.success) throw new Error(result.errorCode)
}

export const closeIncident = (reportId: string, summary: string) =>
  once((key) =>
    callables.closeReport({
      reportId,
      ...(summary.trim() && { closureSummary: summary.trim() }),
      ...key,
    }),
  )

export const reopenIncident = (reportId: string, reason: string) =>
  once((key) => callables.reopenReport({ reportId, reason, ...key }))

/** A finished incident cannot take a team. It is closed first, and then opened again. */
export async function openAgain({ id, status }: Pick<Incident, 'id' | 'status'>, why: string) {
  if (status === 'resolved') await closeIncident(id, '')
  await reopenIncident(id, why)
}

/** `readUpTo` is the newest that stood on our screen: later words still ring. */
export const writeToCitizen = (
  reportId: string,
  readUpTo: number,
  say: Say,
  idempotencyKey: IdempotencyKey,
) =>
  once((key) => callables.writeToCitizen({ reportId, readUpTo, say, ...key }), { idempotencyKey })

interface WhoWaits {
  townId: string
  barangay?: string
}

export const countWaiting = (who: WhoWaits) =>
  once((key) => callables.writeToWaiting({ ...who, say: null, ...key }))

/** With the same key again it only reaches who was missed. */
export const writeToWaiting = (
  what: WhoWaits & { say: SayToAll },
  idempotencyKey: IdempotencyKey,
) => once((key) => callables.writeToWaiting({ ...what, ...key }), { idempotencyKey })

/** The citizen sees that we read it, and nobody here is told about it any more. */
export const readCitizen = (reportId: string, readUpTo: number) =>
  once((key) => callables.writeToCitizen({ reportId, readUpTo, say: null, ...key }))

/** The same after a call, and the history says who made it. */
export const calledCitizen = (reportId: string, readUpTo: number) =>
  once((key) => callables.writeToCitizen({ reportId, readUpTo, say: 'called', ...key }))

/** "Do you still need help there?", asked in a call. */
export const theySaid = (reportId: string, said: SaidByPhone) =>
  once((key) => callables.theySaid({ reportId, said, ...key }))

export const askProvince = (reportId: string, need: ProvinceNeed) =>
  once((key) => callables.askProvince({ reportId, need, ...key }))

/** Not needed any more, or they have read that it will not come. */
export const noProvinceHelp = (reportId: string, dropAskedAt: number) =>
  once((key) => callables.askProvince({ reportId, dropAskedAt, ...key }))

export const answerTown = (reportId: string, answer: TownAnswer, askedAt: number) =>
  once((key) => callables.answerTown({ reportId, answer, askedAt, ...key }))

export const takeOffMap = (reportId: string) =>
  once((key) => callables.unpublishReport({ reportId, reason: 'sensitive_content', ...key }))

export const showToCitizens = (surface: 'feed' | 'alerts', contentId: string, visible: boolean) =>
  once((key) =>
    callables.setCitizenContentVisibility({
      surface,
      contentId,
      visibility: visible ? 'public' : 'internal',
      reason: surface === 'alerts' ? 'other' : 'sensitive_content',
      ...key,
    }),
  )

/** Rings the phones of all their own people who are on no incident. */
export const askEveryone = (ask: RollCallInput) =>
  once((key) => callables.rollCall({ ...ask, ...key }))

/** Only who has not answered. */
export const ringAgain = (callId: string) => once((key) => callables.ringAgain({ callId, ...key }))

/** They said that they need help, and somebody here has them. */
export const reachedThem = (responderUid: string) =>
  once((key) => callables.settleRollCall({ responderUid, ...key }))

/** A post in the community feed, in the name of the office. */
export const postAsOffice = (post: { where: string; words: string; isPinned: boolean }) =>
  once((key) => callables.postAsOffice({ ...post, ...key }))

export const judgePost = (postId: string, change: PostChange) =>
  once((key) => callables.judgePost({ postId, change, ...key }))

/** Who wrote this post may not post for a while. Null allows it again. */
export const stopPosting = (postId: string, stop: PostingBan) =>
  once((key) => callables.stopPosting({ postId, stop, ...key }))

/** `where` is the town that stopped them, or the province. */
export const allowPosting = (postId: string, where: string) =>
  once((key) => callables.stopPosting({ postId, stop: null, where, ...key }))

export const setDuty = (uid: string, onDuty: boolean) =>
  once((key) =>
    callables.bulkAvailabilityOverride({
      uids: [uid],
      status: onDuty ? 'available' : 'off_duty',
      ...key,
    }),
  )

export const pauseAccount = (uid: string) =>
  once((key) => callables.suspendResponder({ uid, ...key }))

export const resumeAccount = (uid: string) =>
  once((key) => callables.reinstateResponder({ uid, ...key }))

export const removeAccount = (uid: string) =>
  once((key) => callables.revokeResponder({ uid, ...key }))

export const addResponder = (person: {
  displayName: string
  email: string
  phone: string
  agencyId: string
  municipalityId: string
  specializations?: Skill[]
}) => once((key) => callables.createResponder({ ...person, ...key }))

export const addOfficeAccount = (
  person: Omit<Parameters<typeof callables.createUser>[0], 'idempotencyKey'>,
) => once((key) => callables.createUser({ ...person, ...key }))

export const updateAccount = (
  uid: string,
  changed: Omit<Parameters<typeof callables.updateAccount>[0], 'uid' | 'idempotencyKey'>,
) => once((key) => callables.updateAccount({ uid, ...changed, ...key }))

/** Firebase sends it. The link lets them choose a password that no admin ever sees. */
export const sendPasswordLink = (email: string) => sendPasswordResetEmail(auth, email)

export const resetSecondStep = (uid: string) =>
  once((key) => callables.resetUserTotp({ uid, ...key }))

export const officeAccount = {
  pause: (uid: string) => once((key) => callables.suspendUser({ uid, ...key })),
  resume: (uid: string) => once((key) => callables.reinstateUser({ uid, ...key })),
  remove: (uid: string) => once((key) => callables.revokeUser({ uid, ...key })),
}

export const saveAgency = (
  agency: Omit<Parameters<typeof callables.saveAgency>[0], 'idempotencyKey'>,
) => once((key) => callables.saveAgency({ ...agency, ...key }))

type TownHelp = Parameters<typeof callables.changeTownHelp>[0]

/** `seen` is the entry as it was on the screen. Left out for a new one, and `entry: null` takes it away. */
export const changeTownHelp = (
  municipalityId: string,
  change: Pick<TownHelp, 'list' | 'entry'>,
  seen?: { id: string; updatedAt: number },
) =>
  once((key) =>
    callables.changeTownHelp({
      ...{ municipalityId, ...change, ...key },
      ...(seen && { id: seen.id, seenAt: seen.updatedAt }),
    } as TownHelp),
  )

/** Both answer with the notes as they are now. */
export const leaveShiftNote = (words: string) =>
  once((key) => callables.shiftNote({ kind: 'leave', words, ...key }))

export const gotShiftNote = (noteId: string) =>
  once((key) => callables.shiftNote({ kind: 'got_it', noteId, ...key }))
