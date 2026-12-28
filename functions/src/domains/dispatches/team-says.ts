import { onCall, HttpsError } from 'firebase-functions/v2/https'
import {
  FieldValue,
  Timestamp,
  type DocumentData,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, TEAM_WORDS } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getResponderCallableCorsOrigins } from '../shared/callable-config.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { bantayogErrorToHttps, requireAuth } from '../shared/https-error.js'
import { readClosed, writeReopened, type Reopened } from '../reports/reopen-report.js'
import { readRecentOwnDispatch, type AssignedDispatch } from './assigned-dispatch.js'
import { writeTeamEvent } from './team-event.js'

const common = {
  dispatchId: z.string().min(1).max(128),
  /** When it was tapped. Without signal that can be long before it gets here. */
  saidAt: z.number().int().positive(),
  idempotencyKey: z.uuid(),
}
const schema = z.union([
  z.object({ ...common, text: z.string().trim().min(1).max(500) }).strict(),
  // "I saw this", about the news with this time.
  z.object({ ...common, sawNewsAt: z.number() }).strict(),
])

type TeamSaysDeps = z.infer<typeof schema> & { actor: { uid: string }; now: Timestamp }

const { safe, toNewPlace, atNewPlace } = TEAM_WORDS
const NO_ANSWER_NEEDED: string[] = [safe, toNewPlace, atNewPlace]
/** More than this is history. Whoever calls them hears the rest. */
const MOST_WORDS = 5

function said(text: string, at: number, gotAt: number, dispatch: DocumentData) {
  const { at: newest = 0 } = (dispatch.says ?? {}) as { at?: number }
  const { words = [] } = (dispatch.told ?? {}) as { words?: string[] }
  const changes = {
    // Two that waited for signal can arrive in any order. The newest one counts.
    ...(at >= newest && { says: { text, at, gotAt } }),
    // For the server they stay "on scene": there is no way back from that.
    ...(text === toNewPlace && { toNewPlace: true }),
    ...(text === atNewPlace && { toNewPlace: false }),
    // "We cannot find the place": it stays on top of the list until somebody reacts.
    ...(!NO_ANSWER_NEEDED.includes(text) && {
      told: { at: gotAt, words: [...words, text].slice(-MOST_WORDS) },
    }),
  }
  return { type: 'team_says', reason: text, changes } as const
}

const STOPPED = ['cancelled', 'superseded']

/** The office does not have to call them about it any more, unless more has changed since. */
function saw(newsAt: number, at: number, dispatch: DocumentData) {
  const isThisNews = (dispatch.tell as { at?: number } | undefined)?.at === newsAt
  const changes = { sawNewsAt: at, ...(isThisNews && { tell: FieldValue.delete() }) }
  return { type: 'team_saw', changes } as const
}

type Told = Pick<Reopened, 'actorUid' | 'at' | 'correlationId' | 'reason'>

/** Reads first and then writes, so nothing else may have been written yet. */
async function afterTheEnd(
  tx: Transaction,
  db: Firestore,
  { reportId, status }: AssignedDispatch,
  told: Told,
) {
  const { isClosed, hasOps } = await readClosed(tx, db, reportId)
  if (!isClosed && !STOPPED.includes(status)) return null
  if (isClosed) {
    const change = { reportId, from: 'closed', to: 'reopened', hasOps } as const
    writeReopened(tx, db, { ...change, ...told, actorRole: 'responder' })
  }
  return { helpOpen: true }
}

/**
 * A team tells the office what it sees: "The road is blocked". It goes on the
 * dispatch, the record every admin screen already watches, and in the history.
 */
export async function teamSaysCore(
  db: Firestore,
  { now, ...payload }: TeamSaysDeps,
): Promise<{ status: 'said'; at: number }> {
  const { dispatchId, saidAt, idempotencyKey, actor } = payload
  const at = Math.min(saidAt, now.toMillis())
  const { result } = await withIdempotency(
    db,
    { key: `teamSays:${actor.uid}:${idempotencyKey}`, payload, now: () => now.toMillis() },
    async () => {
      await enforceRateLimit(db, {
        key: `teamSays:${actor.uid}`,
        limit: 30,
        windowSeconds: 60,
        now,
      })
      return db.runTransaction(async (tx) => {
        const own = { dispatchId, uid: actor.uid, now: now.toMillis() }
        const dispatch = await readRecentOwnDispatch(tx, db, own)
        const { changes, ...event } =
          'text' in payload
            ? said(payload.text, at, own.now, dispatch)
            : saw(payload.sawNewsAt, at, dispatch)
        // They were there without signal while the office ended it. Nobody would look at
        // this any more, and it can be "there are more people".
        const late =
          'text' in payload && payload.text !== safe
            ? await afterTheEnd(tx, db, dispatch, {
                ...{ actorUid: actor.uid, at: own.now, correlationId: idempotencyKey },
                reason: `The team told us: ${payload.text}`,
              })
            : null
        tx.update(db.collection('dispatches').doc(dispatchId), { ...changes, ...late })
        writeTeamEvent(tx, db, { ...event, dispatchId, dispatch, actorUid: actor.uid, at })
        return { status: 'said' as const, at }
      })
    },
  )
  return result
}

export const teamSays = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    timeoutSeconds: 10,
    cors: getResponderCallableCorsOrigins(),
  },
  async (request) => {
    const { uid, claims } = requireAuth(request, ['responder'])
    if (claims.accountStatus !== 'active') {
      throw new HttpsError('permission-denied', 'account is not active')
    }
    const parsed = schema.safeParse(request.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
    try {
      return await teamSaysCore(adminDb, { ...parsed.data, actor: { uid }, now: Timestamp.now() })
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
