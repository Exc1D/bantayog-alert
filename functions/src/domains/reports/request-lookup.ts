import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getFirestore, type Firestore, Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  talkOf,
  type TalkMessage,
} from '@bantayog/shared-validators'
import { bantayogErrorToHttps } from '../shared/https-error.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { getCitizenCallableCorsOrigins } from '../shared/callable-config.js'
import { hashSecret, reportIdFor } from './report-secret.js'

const payloadSchema = z.union([
  z
    .object({
      publicRef: z.string().regex(/^[a-z0-9]{8}$/),
      secret: z.string().min(1).max(64),
      // Only the tracking screen shows the steps; the report list asks for
      // status alone and does not pay for the history read.
      includeHistory: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      secret: z.string().min(1).max(64),
    })
    .strict(),
])

export interface RequestLookupInput {
  db: Firestore
  data: unknown
  auth?: { uid: string } | undefined
}

export interface StatusHistoryEntry {
  status: string
  at: number
}

export interface RequestLookupResult {
  publicRef: string
  status: string
  lastStatusAt: number
  municipalityLabel: string
  /** When each status was reached, oldest first. Lets the citizen see "Seen at 14:02". */
  history: StatusHistoryEntry[]
  /** What the office and the citizen wrote, oldest first. Only the tracking screen asks.
   *  Left out when it could not be read. */
  talk?: TalkMessage[]
  /** When the office last read or answered it. */
  officeSeenAt?: number
}

// A report has a handful of transitions (every report_events write is one);
// this only bounds a pathological one.
const MAX_HISTORY_EVENTS = 50

// The dates are a nicety: a slow read must not hold up, or time out, the
// status the citizen asked for.
const HISTORY_READ_TIMEOUT_MS = 2_000

// The largest time a JavaScript Date can show; anything beyond renders as an
// invalid date and would break the tracking screen.
const MAX_DATE_MS = 8.64e15

// Event names that differ from the report status they leave behind.
const EVENT_STATUS_ALIASES: Readonly<Record<string, string>> = {
  citizen_cancelled: 'cancelled',
}

// Event times are millis from most writers and a server Timestamp from others.
function toMillis(value: unknown): number | undefined {
  const ms =
    typeof value === 'number' ? value : value instanceof Timestamp ? value.toMillis() : undefined
  return ms !== undefined && Number.isFinite(ms) && Math.abs(ms) <= MAX_DATE_MS ? ms : undefined
}

function withTimeout<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      console.warn('[requestLookup] status history read timed out')
      resolve(fallback)
    }, ms)
  })
  return Promise.race([work, timeout]).finally(() => {
    clearTimeout(timer)
  })
}

/**
 * The citizen-safe view of report_events: status and time only. Actor IDs,
 * reasons and notes are staff data and never leave the server. A failed read
 * costs the timeline, never the lookup itself.
 */
async function readStatusHistory(db: Firestore, reportId: string): Promise<StatusHistoryEntry[]> {
  try {
    const events = await db
      .collection('report_events')
      .where('reportId', '==', reportId)
      .limit(MAX_HISTORY_EVENTS)
      .get()
    const history: StatusHistoryEntry[] = []
    for (const doc of events.docs) {
      const data = doc.data()
      const at = toMillis(data.at)
      if (typeof data.to === 'string' && at !== undefined) {
        history.push({ status: EVENT_STATUS_ALIASES[data.to] ?? data.to, at })
      }
    }
    return history.sort((a, b) => a.at - b.at)
  } catch (err: unknown) {
    console.warn('[requestLookup] status history unavailable', err)
    return []
  }
}

/** What they wrote. Who at the office wrote it, and whether a phone rang, is for staff. */
async function readTalk(
  db: Firestore,
  reportId: string,
): Promise<Pick<RequestLookupResult, 'talk' | 'officeSeenAt'>> {
  const snap = await db
    .collection('report_private')
    .doc(reportId)
    .get()
    .catch((err: unknown) => {
      console.error('[requestLookup] could not read what was written', err)
    })
  // Left out, the phone keeps what it has. An empty list would say that nobody wrote.
  if (!snap) return {}
  const known = snap.data()
  const seen: unknown = known?.officeSeenAt
  return {
    talk: talkOf(known?.talk).map(({ noRing: _, ...message }) => message),
    ...(typeof seen === 'number' && { officeSeenAt: seen }),
  }
}

export async function requestLookupImpl(input: RequestLookupInput): Promise<RequestLookupResult> {
  const parsed = payloadSchema.safeParse(input.data)
  if (!parsed.success) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'Invalid lookup request payload.')
  }

  const data = parsed.data
  const secretOnlyPath = !('publicRef' in data)
  const includeHistory = 'includeHistory' in data && data.includeHistory === true

  let resolvedPublicRef: string
  let reportId: string

  if (secretOnlyPath) {
    const secretHash = hashSecret(data.secret)
    if (input.auth === undefined) {
      throw new BantayogError(
        BantayogErrorCode.UNAUTHORIZED,
        'Authentication required for secret-only lookup.',
      )
    }

    const secretSnap = await input.db.collection('secret_lookup').doc(secretHash).get()
    if (!secretSnap.exists) {
      throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Unknown secret.')
    }

    const secretDoc = secretSnap.data()
    if (
      !secretDoc ||
      typeof secretDoc.publicRef !== 'string' ||
      typeof secretDoc.reportId !== 'string' ||
      typeof secretDoc.expiresAt !== 'number'
    ) {
      console.error('[requestLookup] secret_lookup doc malformed for hash:', secretHash)
      throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Invalid secret record.')
    }
    if (secretDoc.expiresAt < Date.now()) {
      throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Secret expired.')
    }

    resolvedPublicRef = secretDoc.publicRef
    reportId = secretDoc.reportId
  } else {
    const { publicRef } = data
    resolvedPublicRef = publicRef

    reportId = await reportIdFor(input.db, { publicRef, secret: data.secret })
  }

  const reportSnap = await input.db.collection('reports').doc(reportId).get()
  if (!reportSnap.exists) {
    throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Report not found.')
  }

  const report = reportSnap.data() as {
    status?: string
    municipalityLabel?: string
    submittedAt?: number
    updatedAt?: number
  }

  const [history, words] = includeHistory
    ? await Promise.all([
        withTimeout(readStatusHistory(input.db, reportId), HISTORY_READ_TIMEOUT_MS, []),
        withTimeout(readTalk(input.db, reportId), HISTORY_READ_TIMEOUT_MS, {}),
      ])
    : [[], { talk: [] }]

  return {
    publicRef: resolvedPublicRef,
    status: report.status ?? 'unknown',
    lastStatusAt: report.updatedAt ?? report.submittedAt ?? 0,
    municipalityLabel: report.municipalityLabel ?? 'Unknown',
    history,
    ...words,
  }
}

export const requestLookup = onCall(
  {
    region: 'asia-southeast1',
    cors: getCitizenCallableCorsOrigins(),
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
  },
  async (request) => {
    const rlKey = request.auth?.uid ?? `anon:${request.rawRequest.ip ?? 'unknown'}`
    await enforceRateLimit(getFirestore(), {
      key: `requestLookup:${rlKey}`,
      limit: 30,
      windowSeconds: 60,
      now: Timestamp.now(),
    })
    try {
      return await requestLookupImpl({
        db: getFirestore(),
        data: request.data,
        auth: request.auth ?? undefined,
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) {
        throw bantayogErrorToHttps(err)
      }
      console.error('requestLookup failed:', err)
      throw new HttpsError('internal', 'Lookup failed.')
    }
  },
)
