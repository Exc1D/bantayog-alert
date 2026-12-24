/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { Timestamp } from 'firebase-admin/firestore'
import { dispatchDocSchema } from '@bantayog/shared-validators'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import {
  seedReportAtStatus,
  seedResponderDoc,
  staffClaims,
} from '../../../__tests__/helpers/seed-factories.js'
import { redispatchReportCore } from '../redispatch-report.js'

const itif = (condition: boolean) => (condition ? it : it.skip)

const guarded = await guardInitTestEnvironment(
  { projectId: 'redispatch-report-test', firestore: { host: 'localhost', port: 8081 } },
  'redispatch-report',
)
const testEnv: RulesTestEnvironment | undefined = guarded.env
const available = guarded.available

beforeEach(async () => {
  if (!available || !testEnv) return
  await testEnv.clearFirestore()
})

afterAll(async () => {
  await testEnv?.cleanup()
})

// Mirrors the responder app: it keeps only schema keys, then parses strictly.
function parseLikeResponderApp(data: Record<string, unknown>) {
  const keys = Object.keys(dispatchDocSchema.shape)
  return dispatchDocSchema.safeParse(
    Object.fromEntries(Object.entries(data).filter(([k]) => keys.includes(k))),
  )
}

describe('redispatchReportCore (emulator)', () => {
  itif(available)(
    'creates a new dispatch the responder app can parse, carrying the responder brief',
    async () => {
      await testEnv!.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore() as any
        const { reportId } = await seedReportAtStatus(db, 'verified', { municipalityId: 'daet' })
        await db
          .collection('report_private')
          .doc(reportId)
          .update({ contactPhone: '+639171234567' })
        await db
          .collection('report_ops')
          .doc(reportId)
          .update({ triage: { peopleTrapped: false, peopleInjured: true } })
        await seedResponderDoc(db, {
          uid: 'r2',
          municipalityId: 'daet',
          agencyId: 'bfp-daet',
          isActive: true,
        })
        const oldDispatchId = `${reportId}_r1`
        await db
          .collection('dispatches')
          .doc(oldDispatchId)
          .set({
            dispatchId: oldDispatchId,
            reportId,
            status: 'declined',
            municipalityId: 'daet',
            assignedTo: { uid: 'r1', agencyId: 'pnp-daet', municipalityId: 'daet' },
            schemaVersion: 1,
          })

        const result = await redispatchReportCore(db, {
          oldDispatchId,
          newResponderUid: 'r2',
          reason: 'first responder declined',
          idempotencyKey: crypto.randomUUID(),
          actor: {
            uid: 'admin-1',
            claims: staffClaims({ role: 'municipal_admin', municipalityId: 'daet' }),
          },
          now: Timestamp.now(),
        })

        const newDispatch = (
          await db.collection('dispatches').doc(result.newDispatchId).get()
        ).data() as Record<string, unknown>
        const parsed = parseLikeResponderApp(newDispatch)
        expect(parsed.error?.issues ?? []).toEqual([])
        // Agency admins can read the dispatch, so the number must not be on it.
        expect(JSON.stringify(newDispatch)).not.toContain('+639171234567')
        const contact = await db.collection('dispatch_contacts').doc(result.newDispatchId).get()
        expect(contact.data()).toMatchObject({
          reportId,
          responderUid: 'r2',
          phone: '+639171234567',
        })
        expect(newDispatch.lifeSafety).toEqual({ trapped: false, injured: true })
        const old = (await db.collection('dispatches').doc(oldDispatchId).get()).data()
        expect(old.status).toBe('superseded')

        const events = await db
          .collection('dispatch_events')
          .where('reportId', '==', reportId)
          .get()
        const statusEvents = events.docs.map((d: any) => d.data())
        const scope = {
          type: 'status_changed',
          municipalityId: 'daet',
          at: expect.any(Number),
        }
        expect(statusEvents).toHaveLength(2)
        // Each event belongs to the agency of the responder on that dispatch.
        expect(statusEvents).toContainEqual(
          expect.objectContaining({
            ...scope,
            agencyId: 'bfp-daet',
            dispatchId: result.newDispatchId,
            from: null,
            to: 'pending',
          }),
        )
        expect(statusEvents).toContainEqual(
          expect.objectContaining({
            ...scope,
            agencyId: 'pnp-daet',
            dispatchId: oldDispatchId,
            from: 'declined',
            to: 'superseded',
          }),
        )
      })
    },
  )

  itif(available)(
    'replaces an earlier dispatch to the same responder instead of merging stale details',
    async () => {
      await testEnv!.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore() as any
        const { reportId } = await seedReportAtStatus(db, 'verified', { municipalityId: 'daet' })
        await seedResponderDoc(db, {
          uid: 'r2',
          municipalityId: 'daet',
          agencyId: 'bfp-daet',
          isActive: true,
        })
        // r2 was sent before, when the report still said someone was trapped.
        const earlierDispatchId = `${reportId}_r2`
        await db
          .collection('dispatches')
          .doc(earlierDispatchId)
          .set({
            dispatchId: earlierDispatchId,
            reportId,
            status: 'declined',
            municipalityId: 'daet',
            assignedTo: { uid: 'r2', agencyId: 'bfp-daet', municipalityId: 'daet' },
            lifeSafety: { trapped: true, injured: false },
            declineReason: 'too far',
            schemaVersion: 1,
          })
        const oldDispatchId = `${reportId}_r1`
        await db
          .collection('dispatches')
          .doc(oldDispatchId)
          .set({
            dispatchId: oldDispatchId,
            reportId,
            status: 'declined',
            municipalityId: 'daet',
            assignedTo: { uid: 'r1', agencyId: 'bfp-daet', municipalityId: 'daet' },
            schemaVersion: 1,
          })

        const result = await redispatchReportCore(db, {
          oldDispatchId,
          newResponderUid: 'r2',
          reason: 'first responder declined',
          idempotencyKey: crypto.randomUUID(),
          actor: {
            uid: 'admin-1',
            claims: staffClaims({ role: 'municipal_admin', municipalityId: 'daet' }),
          },
          now: Timestamp.now(),
        })

        const redispatched = (
          await db.collection('dispatches').doc(result.newDispatchId).get()
        ).data() as Record<string, unknown>
        expect(redispatched.status).toBe('pending')
        expect(redispatched).not.toHaveProperty('lifeSafety')
        expect(redispatched).not.toHaveProperty('declineReason')
      })
    },
  )
})
