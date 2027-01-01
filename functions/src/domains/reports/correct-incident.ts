import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  lifeSafetyFromOps,
  MAX_PEOPLE_NEEDING_HELP,
  placeFromOps,
  reportDocSchema,
} from '@bantayog/shared-validators'
import {
  describeIncident,
  describeInFilipino,
  dispatchIncident,
} from '../dispatches/dispatch-incident.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { pushNews, readCopies, writeCopies, writeKnown } from './incident-copies.js'
import { joinedOf, type Joined, type Known } from './joined-reports.js'
import { writeReportEvent } from './report-event.js'
import { OVER } from './set-incident-place.js'
import { reportInTown } from './town-report.js'

const schema = z
  .object({
    reportId: z.string().min(1).max(128),
    reportType: reportDocSchema.shape.reportType,
    severity: reportDocSchema.shape.severity,
    /** What is different about who is in danger. The rest stays: somebody else may have written it. */
    people: z
      .object({
        trapped: z.boolean().optional(),
        hurt: z.boolean().optional(),
        /** Null when nobody knows how many any more. */
        count: z.number().int().min(1).max(MAX_PEOPLE_NEEDING_HELP).nullable().optional(),
      })
      .strict()
      .optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

const words = (value: unknown) => String(value).replaceAll('_', ' ')

type People = NonNullable<z.infer<typeof schema>['people']>
type Fields = Record<string, unknown>

function withPeople(triage: unknown, { trapped, hurt, count }: People): Fields {
  const { peopleNeedingHelp: known, ...rest } = (triage ?? {}) as Fields
  const people = count === undefined ? known : count
  return {
    ...rest,
    peopleTrapped: trapped ?? rest.peopleTrapped === true,
    peopleInjured: hurt ?? rest.peopleInjured === true,
    ...(typeof people === 'number' && { peopleNeedingHelp: people }),
  }
}

/**
 * The office knows better than any of the callers. What the joined reports said counts as
 * well, so nobody is out of danger before those say the same.
 */
function opsWithPeople(ops: Fields, people: People): Fields {
  const calmer = (one: Joined[string]) => {
    const { peopleTrapped, peopleInjured } = (one.triage ?? {}) as Fields
    const said = {
      trapped: people.trapped !== false && peopleTrapped === true,
      hurt: people.hurt !== false && peopleInjured === true,
      // The highest count is the one that is shown, and now the office knows it.
      ...(people.count !== undefined && { count: null }),
    }
    return { ...one, triage: withPeople(one.triage, said) }
  }
  const joined = Object.entries(joinedOf(ops)).map(([id, one]) => [id, calmer(one)] as const)
  return {
    ...{ ...ops, triage: withPeople(ops.triage, people) },
    ...(joined.length > 0 && { joined: Object.fromEntries(joined) }),
  }
}

/** "4 people trapped and hurt", for the history. */
function whoWasThere(ops: Fields): string {
  const { trapped, injured, peopleNeedingHelp: n } = lifeSafetyFromOps(ops) ?? {}
  const danger = [trapped && 'trapped', injured && 'hurt'].filter(Boolean).join(' and ')
  if (!danger && n === undefined) return 'nobody trapped or hurt'
  return `${n === undefined ? '' : `${String(n)} `}people ${danger || 'who need help'}`
}

/**
 * The caller said flood and it is a landslide. Changes what it is, and how bad,
 * in every copy, and tells whoever is already going: they may need other tools.
 */
export async function correctIncidentCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof schema>>,
): Promise<{ reportId: string }> {
  const { reportId, reportType, severity, people, actor } = deps
  return onceForAdmin(db, 'correctIncident', deps, async () => {
    const done = await db.runTransaction(async (tx) => {
      const [reportSnap, opsSnap, copies] = await Promise.all([
        tx.get(db.collection('reports').doc(reportId)),
        tx.get(db.collection('report_ops').doc(reportId)),
        readCopies(tx, db, reportId),
      ])
      const report = reportInTown(reportSnap, actor.claims)
      if (OVER.includes(String(report.status))) {
        throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'Report is already closed')
      }
      const before: Known = { report, ops: opsSnap.data() ?? {} }
      const fixed = { reportType, severity }
      const after: Known = {
        report: { ...report, ...fixed },
        ops: { ...(people ? opsWithPeople(before.ops, people) : before.ops), ...fixed },
      }
      const at = deps.now.toMillis()
      const tell = writeCopies(tx, copies, { before, after, at, isCorrected: true })
      writeKnown(tx, db, reportId, after, {
        ...{ at, more: { reportType } },
        moreOps: { reportType, ...(people && { triage: after.ops.triage }) },
      })
      writeReportEvent(tx, db, {
        eventType: 'facts_corrected',
        ...{ reportId, actor: actor.uid, at },
        reason: [
          `It was: ${words(report.reportType)}`,
          `${words(report.severity)} danger`,
          ...(people ? [whoWasThere(before.ops)] : []),
        ].join(', '),
      })
      const isOther = report.reportType !== reportType || report.severity !== severity
      return {
        ...{ tell, isOther },
        incident: dispatchIncident(after.report, placeFromOps(after.ops)),
      }
    })
    await pushNews(done.tell)
    if (!done.isOther) return { reportId }
    await Promise.all(
      done.tell.teams.map(({ dispatchId, uid }) =>
        sendFcmToResponder({
          uid,
          title: 'The office corrected what it is',
          body: `${describeIncident(done.incident)}. Open the app to see what is known.`,
          fil: {
            title: 'Itinama ng opisina kung ano ito',
            body: `${describeInFilipino(done.incident)}. Buksan ang app para makita ang nalalaman.`,
          },
          data: { kind: 'news', dispatchId, reportId },
        }),
      ),
    )
    return { reportId }
  })
}

export const correctIncident = adminCallable({
  name: 'correctIncident',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: correctIncidentCore,
})
