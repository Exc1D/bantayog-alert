import type { DocumentData, Firestore } from 'firebase-admin/firestore'
import { FieldValue } from 'firebase-admin/firestore'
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
const askSchema = z
  .object({
    ...about,
    /** Null takes the question back. */
    need: z.enum(Object.keys(PROVINCE_NEEDS) as [ProvinceNeed, ...ProvinceNeed[]]).nullable(),
  })
  .strict()
const answerSchema = z
  .object({
    ...about,
    answer: z.enum(['helps', 'cannot']),
    /** Which question was on the screen. The town may have asked for something else since. */
    askedAt: z.number().int().positive(),
  })
  .strict()

const IS_OVER = ['resolved', 'closed', 'rejected', 'cancelled', 'cancelled_false_report']
const askOn = (report: DocumentData | undefined) => report?.provinceAsk as ProvinceAsk | undefined

interface Change {
  ask: ProvinceAsk | null
  event: Pick<Parameters<typeof writeReportEvent>[2], 'eventType' | 'reason'>
}

function change(
  db: Firestore,
  { reportId, actor, now }: AdminDeps<{ reportId: string }>,
  to: (known: ProvinceAsk | undefined, at: number) => Change,
): Promise<void> {
  const ref = db.collection('reports').doc(reportId)
  return db.runTransaction(async (tx) => {
    const report = reportInTown(await tx.get(ref), actor.claims)
    if (report.mergedInto || IS_OVER.includes(report.status as string)) throw no('It is over')
    const at = now.toMillis()
    const { ask, event } = to(askOn(report), at)
    tx.update(ref, { provinceAsk: ask ?? FieldValue.delete() })
    writeReportEvent(tx, db, { ...event, reportId, actor: actor.uid, at })
  })
}

/** A town whose people are all out has nobody left to send, and the radio is busy. */
export function askProvinceCore(db: Firestore, deps: AdminDeps<z.infer<typeof askSchema>>) {
  const { reportId, need } = deps
  return onceForAdmin(db, 'askProvince', deps, async () => {
    await change(db, deps, (known, at) => {
      if (need) {
        const event = { eventType: 'province_asked' as const, reason: PROVINCE_NEEDS[need] }
        return { ask: { need, at }, event }
      }
      if (!known) throw no('Nobody asked')
      return { ask: null, event: { eventType: 'province_ask_withdrawn' } }
    })
    return { reportId }
  })
}

/** The town has to know if somebody comes, or if it has to look elsewhere. */
export function answerTownCore(db: Firestore, deps: AdminDeps<z.infer<typeof answerSchema>>) {
  const { reportId, answer, askedAt } = deps
  return onceForAdmin(db, 'answerTown', deps, async () => {
    await change(db, deps, (known, at) => {
      if (known?.at !== askedAt) throw no('The town asked for something else')
      const event = {
        eventType: answer === 'helps' ? 'province_helps' : 'province_cannot',
      } as const
      return { ask: { ...known, answer, answeredAt: at }, event }
    })
    return { reportId }
  })
}

/** Joined into another incident, the question still waits there. The oldest without an answer. */
export function askedOfProvince(reports: DocumentData[]): { provinceAsk?: ProvinceAsk } {
  const asks = reports.flatMap((report) => askOn(report) ?? []).sort((a, b) => a.at - b.at)
  const ask = asks.find(({ answer }) => !answer) ?? asks.at(-1)
  return ask ? { provinceAsk: ask } : {}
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
