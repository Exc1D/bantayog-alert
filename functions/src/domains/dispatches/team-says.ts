import {
  FieldValue,
  type DocumentData,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore'
import { z } from 'zod'
import { TEAM_WORDS } from '@bantayog/shared-validators'
import { claimTeamPhoto, photoUploadId } from '../asks/claim-team-photo.js'
import {
  onceForResponder,
  responderCallable,
  type ResponderDeps,
} from '../shared/responder-callable.js'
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
  // "Look at this", without being asked.
  z.object({ ...common, photoUploadId }).strict(),
])

type TeamSaysDeps = ResponderDeps<z.infer<typeof schema>>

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
export function teamSaysCore(
  db: Firestore,
  deps: TeamSaysDeps,
): Promise<{ status: 'said'; at: number }> {
  const { dispatchId, actor } = deps
  const now = deps.now.toMillis()
  const at = Math.min(deps.saidAt, now)
  return onceForResponder(db, 'teamSays', deps, () =>
    db.runTransaction(async (tx) => {
      const dispatch = await readRecentOwnDispatch(tx, db, { dispatchId, uid: actor.uid, now })
      if ('photoUploadId' in deps) {
        await showed(tx, db, { ...deps, dispatch, at })
        return { status: 'said' as const, at }
      }
      const { changes, ...event } =
        'text' in deps ? said(deps.text, at, now, dispatch) : saw(deps.sawNewsAt, at, dispatch)
      // They were there without signal while the office ended it. Nobody would look at
      // this any more, and it can be "there are more people".
      const late =
        'text' in deps && deps.text !== safe
          ? await afterTheEnd(tx, db, dispatch, {
              ...{ actorUid: actor.uid, at: now, correlationId: deps.idempotencyKey },
              reason: `The team told us: ${deps.text}`,
            })
          : null
      tx.update(db.collection('dispatches').doc(dispatchId), { ...changes, ...late })
      writeTeamEvent(tx, db, { ...event, dispatchId, dispatch, actorUid: actor.uid, at })
      return { status: 'said' as const, at }
    }),
  )
}

/** The photo writes itself on the dispatch when it lands: it can be much later. */
async function showed(
  tx: Transaction,
  db: Firestore,
  photo: TeamSaysDeps & {
    photoUploadId: string
    dispatch: DocumentData & AssignedDispatch
    at: number
  },
): Promise<void> {
  const { dispatch, dispatchId, actor, at } = photo
  const { agencyId, municipalityId } = dispatch.assignedTo
  const claim = await claimTeamPhoto(tx, db, photo.photoUploadId, {
    ...{ holder: { collection: 'dispatches', id: dispatchId }, agencyId },
    ...{ reportId: dispatch.reportId, responderUid: actor.uid, now: photo.now.toMillis() },
    municipalityId: (dispatch.municipalityId as string | undefined) ?? municipalityId,
  })
  claim()
  writeTeamEvent(tx, db, { type: 'team_photo', dispatchId, dispatch, actorUid: actor.uid, at })
}

export const teamSays = responderCallable({ schema, core: teamSaysCore })
