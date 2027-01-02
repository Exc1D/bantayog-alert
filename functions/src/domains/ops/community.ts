import type { Firestore, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  CAMARINES_NORTE_MUNICIPALITIES,
  MAX_POST_WORDS,
  MAX_VERDICT_WORDS,
  STOP_REASONS,
  WHOLE_PROVINCE,
} from '@bantayog/shared-validators'
import { coversTown, type AdminClaims } from '../dispatches/dispatch-scope.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { officeName } from '../shared/office-name.js'
import { stopRef } from './posting-stops.js'

const { CONFLICT, FAILED_PRECONDITION, FORBIDDEN, MUNICIPALITY_NOT_FOUND, NOT_FOUND } =
  BantayogErrorCode
const no = (code: BantayogErrorCode, why: string) => new BantayogError(code, why)

const ROLES = ['municipal_admin', 'provincial_superadmin']
const DAY_MS = 24 * 60 * 60_000

interface Place {
  municipalityId: string
  municipalityLabel: string
  office: string
}

/** Whose words these are, and who sees them. Refuses a town that is not theirs. */
function placeFor(claims: AdminClaims, where: string): Place {
  const isProvince = claims.role === 'provincial_superadmin'
  if (where === WHOLE_PROVINCE) {
    if (!isProvince) throw no(FORBIDDEN, 'Only the province writes to every town')
    return {
      ...{ municipalityId: WHOLE_PROVINCE, municipalityLabel: 'Camarines Norte' },
      office: officeName(claims),
    }
  }
  if (!coversTown(claims, where)) throw no(FORBIDDEN, 'Not your municipality')
  const town = CAMARINES_NORTE_MUNICIPALITIES.find(({ id }) => id === where)
  if (!town) throw no(MUNICIPALITY_NOT_FOUND, 'Unknown town')
  return {
    ...{ municipalityId: town.id, municipalityLabel: town.label },
    office: officeName(claims),
  }
}

interface Deed {
  action: 'office_post' | 'verdict' | 'kept' | 'pinned' | 'unpinned' | 'stopped' | 'allowed'
  /** The post, or the person. */
  contentId: string
  more?: Record<string, unknown>
}

function writeDown(tx: Transaction, db: Firestore, deps: AdminDeps<object>, deed: Deed): void {
  tx.set(db.collection('moderation_incidents').doc(), {
    ...{ contentSurface: 'feed', contentId: deed.contentId, action: deed.action },
    ...deed.more,
    ...{ actor: deps.actor.uid, actorRole: deps.actor.claims.role ?? 'unknown' },
    ...{ at: deps.now.toMillis(), schemaVersion: 1 },
  })
}

// ------------------------------------------------------------ office post ---

const postSchema = z
  .object({
    /** A town, or the whole province. */
    where: z.string().min(1).max(64),
    words: z.string().trim().min(3).max(MAX_POST_WORDS),
    isPinned: z.boolean(),
    idempotencyKey: z.uuid(),
  })
  .strict()

/** A post of the office. `office` is what makes it official, and only this writes it. */
export async function postAsOfficeCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof postSchema>>,
): Promise<{ postId: string }> {
  const place = placeFor(deps.actor.claims, deps.where)
  return onceForAdmin(db, 'postAsOffice', deps, () =>
    db.runTransaction((tx) => {
      const ref = db.collection('situation_updates').doc()
      tx.set(ref, {
        ...place,
        // The feed shows who wrote it, and an admin is not written there by name.
        authorUid: `office:${place.municipalityId}`,
        ...{ createdAt: deps.now.toMillis(), body: deps.words, visibility: 'public' },
        ...{ hazardType: 'other', condition: 'other', reportedCount: 0 },
        ...(deps.isPinned && { isPinned: true }),
      })
      writeDown(tx, db, deps, { action: 'office_post', contentId: ref.id })
      return Promise.resolve({ postId: ref.id })
    }),
  )
}

export const postAsOffice = adminCallable({
  ...{ name: 'postAsOffice', roles: ROLES, schema: postSchema },
  core: postAsOfficeCore,
})

// ------------------------------------------------------- about one post ---

const judgeSchema = z
  .object({
    postId: z.string().min(1).max(128),
    change: z.discriminatedUnion('kind', [
      z
        .object({
          kind: z.literal('verdict'),
          isTrue: z.boolean(),
          words: z.string().trim().max(MAX_VERDICT_WORDS),
        })
        .strict()
        .refine(({ isTrue, words }) => isTrue || words.length >= 3),
      z.object({ kind: z.literal('no_verdict') }).strict(),
      /** People flagged it, and somebody looked: it can stay. */
      z.object({ kind: z.literal('keep') }).strict(),
      z.object({ kind: z.literal('pin'), isPinned: z.boolean() }).strict(),
    ]),
    idempotencyKey: z.uuid(),
  })
  .strict()

type JudgeDeps = AdminDeps<z.infer<typeof judgeSchema>>

/** What is written on the post, and what is written down about it. */
function toWrite({ change, now, actor }: JudgeDeps, post: Record<string, unknown>) {
  if (change.kind === 'pin') {
    if (!post.office) throw no(FAILED_PRECONDITION, 'Only a post of an office stays at the top')
    const { isPinned } = change
    return { fields: { isPinned }, action: isPinned ? 'pinned' : 'unpinned' } as const
  }
  if (change.kind === 'keep') return { fields: { isFlagged: false }, action: 'kept' } as const
  if (post.office) throw no(FAILED_PRECONDITION, 'This is a post of an office')
  const verdict = change.kind === 'verdict' && {
    ...{ isTrue: change.isTrue, words: change.words, at: now.toMillis() },
    office: placeFor(actor.claims, String(post.municipalityId)).office,
  }
  return { fields: { verdict: verdict || null, isFlagged: false }, action: 'verdict' } as const
}

export function judgePostCore(db: Firestore, deps: JudgeDeps): Promise<{ postId: string }> {
  return onceForAdmin(db, 'judgePost', deps, () =>
    db.runTransaction(async (tx) => {
      const ref = db.collection('situation_updates').doc(deps.postId)
      const post = (await tx.get(ref)).data()
      if (!post) throw no(NOT_FOUND, 'Post not found')
      if (!coversTown(deps.actor.claims, post.municipalityId)) {
        throw no(FORBIDDEN, 'Post not in your municipality')
      }
      const { fields, action } = toWrite(deps, post)
      tx.update(ref, { ...fields, updatedAt: deps.now.toMillis() })
      writeDown(tx, db, deps, { action, contentId: deps.postId, more: fields })
      return { postId: deps.postId }
    }),
  )
}

export const judgePost = adminCallable({
  ...{ name: 'judgePost', roles: ROLES, schema: judgeSchema },
  core: judgePostCore,
})

// ------------------------------------------------------ about one person ---

const stopSchema = z
  .object({
    /** Somebody who posted this, in a town of this admin. */
    postId: z.string().min(1).max(128),
    /** Null allows them to post again. */
    stop: z
      .object({
        why: z.enum(STOP_REASONS),
        /** Null is until somebody allows it again. */
        days: z.union([z.literal(1), z.literal(7), z.null()]),
      })
      .strict()
      .nullable(),
    /** Whose stop is lifted: a town's, or the province's. Left out, it is their own. */
    where: z.string().min(1).max(64).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

/**
 * A town stops a person in that town only, the province everywhere. The
 * province can also lift what a town set, and not the other way round. They can
 * always send a report and read the feed: this is only about posting.
 */
export function stopPostingCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof stopSchema>>,
): Promise<{ until: number | null }> {
  const { actor, postId, stop } = deps
  return onceForAdmin(db, 'stopPosting', deps, () =>
    db.runTransaction(async (tx) => {
      const post = (await tx.get(db.collection('situation_updates').doc(postId))).data()
      if (!post) throw no(NOT_FOUND, 'Post not found')
      if (post.office) throw no(FAILED_PRECONDITION, 'This is a post of an office')
      const isProvince = actor.claims.role === 'provincial_superadmin'
      const { office } = placeFor(actor.claims, String(post.municipalityId))
      const own = isProvince ? WHOLE_PROVINCE : String(post.municipalityId)
      const where = stop ? own : (deps.where ?? own)
      const uid = String(post.authorUid)
      const ref = stopRef(db, where, uid)
      if (!stop) {
        placeFor(actor.claims, where)
        if (!(await tx.get(ref)).exists) throw no(CONFLICT, 'They can already post')
        tx.delete(ref)
        writeDown(tx, db, deps, { action: 'allowed', contentId: postId, more: { uid, where } })
        return { until: null }
      }
      const at = deps.now.toMillis()
      const until = stop.days === null ? null : at + stop.days * DAY_MS
      tx.set(ref, {
        ...{ kind: 'posting_stop', uid, municipalityId: where, office, why: stop.why, until },
        // So that the list can say who this is: nobody knows them by a number.
        ...{ postId, lastWords: String(post.body).slice(0, 200), at, actor: actor.uid },
        schemaVersion: 1,
      })
      writeDown(tx, db, deps, { action: 'stopped', contentId: postId, more: { uid, where, until } })
      return { until }
    }),
  )
}

export const stopPosting = adminCallable({
  ...{ name: 'stopPosting', roles: ROLES, schema: stopSchema },
  core: stopPostingCore,
})
