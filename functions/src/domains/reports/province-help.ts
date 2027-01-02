import type { DocumentData, Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  PROVINCE_NEEDS,
  type ProvinceAsk,
  type ProvinceNeed,
} from '@bantayog/shared-validators'
import { PROVINCIAL_SUPERADMIN } from '../../constants/roles.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { writeReportEvent } from './report-event.js'
import { reportInTown } from './town-report.js'

const no = (why: string) => new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, why)

const about = { reportId: z.string().min(1).max(128), idempotencyKey: z.uuid() }
/** Which question. The list can have changed since it was on the screen. */
const askedAt = z.number().int().positive()
const askSchema = z.union([
  z
    .object({
      ...about,
      need: z.enum(Object.keys(PROVINCE_NEEDS) as [ProvinceNeed, ...ProvinceNeed[]]),
    })
    .strict(),
  // They do not need it any more, or have read that it will not come.
  z.object({ ...about, dropAskedAt: askedAt }).strict(),
])
const answerSchema = z
  .object({
    ...about,
    /** `seen`: they know that the town needs it no more. */
    answer: z.enum(['helps', 'cannot', 'seen']),
    askedAt,
  })
  .strict()

const IS_OVER = ['resolved', 'closed', 'rejected', 'cancelled', 'cancelled_false_report']
const asksOn = (report: DocumentData | undefined) => (report?.provinceAsks ?? []) as ProvinceAsk[]

interface Change {
  asks: ProvinceAsk[]
  event: Pick<Parameters<typeof writeReportEvent>[2], 'eventType' | 'reason'>
}

function change(
  db: Firestore,
  { reportId, actor, now }: AdminDeps<{ reportId: string }>,
  to: (known: ProvinceAsk[], at: number) => Change | null,
): Promise<void> {
  const ref = db.collection('reports').doc(reportId)
  return db.runTransaction(async (tx) => {
    const report = reportInTown(await tx.get(ref), actor.claims)
    if (report.mergedInto || IS_OVER.includes(report.status as string)) throw no('It is over')
    const at = now.toMillis()
    const changed = to(asksOn(report), at)
    if (!changed) return
    tx.update(ref, { provinceAsks: changed.asks })
    writeReportEvent(tx, db, { ...changed.event, reportId, actor: actor.uid, at })
  })
}

/** The one that was on the screen, changed into another, or taken out. */
function changeOne(
  asks: ProvinceAsk[],
  askedAt: number,
  to: (ask: ProvinceAsk) => ProvinceAsk | null,
): { asks: ProvinceAsk[]; reason: string } {
  const ask = asks.find((one) => one.at === askedAt)
  if (!ask) throw no('The town has changed this')
  const changed = to(ask)
  return {
    asks: asks.flatMap((one) => (one === ask ? (changed ?? []) : one)),
    reason: PROVINCE_NEEDS[ask.need],
  }
}

/** Two desks can ask for the same at once. A new try takes the place of an old "no". */
function withAsk(known: ProvinceAsk[], need: ProvinceNeed, at: number): Change | null {
  const isOpen = (one: ProvinceAsk) => one.answer !== 'cannot' && !one.withdrawnAt
  if (known.some((one) => one.need === need && isOpen(one))) return null
  const others = known.filter((one) => one.need !== need || one.answer !== 'cannot')
  return {
    asks: [...others, { need, at }],
    event: { eventType: 'province_asked', reason: PROVINCE_NEEDS[need] },
  }
}

/** A town whose people are all out has nobody left to send, and the radio is busy. */
export function askProvinceCore(db: Firestore, deps: AdminDeps<z.infer<typeof askSchema>>) {
  const { reportId } = deps
  return onceForAdmin(db, 'askProvince', deps, async () => {
    await change(db, deps, (known, at) => {
      if ('need' in deps) return withAsk(known, deps.need, at)
      // A boat that was promised may be on the way already. The province has to stop it.
      const { asks, reason } = changeOne(known, deps.dropAskedAt, (ask) =>
        ask.answer === 'helps' ? { ...ask, withdrawnAt: at } : null,
      )
      return { asks, event: { eventType: 'province_ask_withdrawn', reason } }
    })
    return { reportId }
  })
}

const ANSWERED = {
  helps: 'province_helps',
  cannot: 'province_cannot',
  seen: 'province_stood_down',
} as const

/** The town has to know if somebody comes, or if it has to look elsewhere. */
export function answerTownCore(db: Firestore, deps: AdminDeps<z.infer<typeof answerSchema>>) {
  const { reportId, answer, askedAt } = deps
  return onceForAdmin(db, 'answerTown', deps, async () => {
    await change(db, deps, (known, at) => {
      const { asks, reason } = changeOne(known, askedAt, (ask) => {
        if (answer === 'seen') return ask.withdrawnAt ? null : ask
        if (ask.withdrawnAt) throw no('The town does not need it any more')
        return { ...ask, answer, answeredAt: at }
      })
      return { asks, event: { eventType: ANSWERED[answer], reason } }
    })
    return { reportId }
  })
}

/** Joined into another incident, every question still waits there. */
export function askedOfProvince(reports: DocumentData[]): { provinceAsks?: ProvinceAsk[] } {
  const provinceAsks = reports.flatMap(asksOn).sort((a, b) => a.at - b.at)
  return provinceAsks.length > 0 ? { provinceAsks } : {}
}

export const askProvince = adminCallable({
  name: 'askProvince',
  roles: ['municipal_admin'],
  schema: askSchema,
  core: askProvinceCore,
})

export const answerTown = adminCallable({
  name: 'answerTown',
  roles: [PROVINCIAL_SUPERADMIN],
  schema: answerSchema,
  core: answerTownCore,
})
