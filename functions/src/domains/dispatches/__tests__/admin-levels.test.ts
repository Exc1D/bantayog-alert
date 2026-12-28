import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'

vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))
vi.mock('../../ops/fcm-send.js', () => ({
  sendFcmToResponder: vi.fn(() => Promise.resolve({ warnings: [] })),
  sendFcmToCitizen: vi.fn(() => Promise.resolve({ warnings: [] })),
}))

import {
  agencyAssistanceRequestDocSchema,
  type DispatchStatus,
  type ReportStatus,
} from '@bantayog/shared-validators'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { closeReportCore } from '../../reports/close-report.js'
import { mirrorDispatchStatusToReportInTransaction } from '../../reports/dispatch-report-mirror.js'
import { dispatchMirrorToReportCore } from '../../reports/dispatch-mirror-to-report.js'
import { reopenReportCore } from '../../reports/reopen-report.js'
import { declineAgencyHelpCore, requestAgencyHelpCore } from '../agency-help.js'
import { cancelDispatchCore } from '../cancel-dispatch.js'
import { dispatchResponderCore } from '../dispatch-responder.js'
import { escalateDispatchCore } from '../escalate-dispatch.js'
import { markDispatchUnableToCompleteCore } from '../mark-dispatch-unable-to-complete.js'

const db = adminTestDb('admin-levels-test')
const NOW = Timestamp.fromMillis(1_800_000_000_000)

const town = { uid: 'town', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const otherTown = { uid: 'other', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
const province = { uid: 'province', claims: { role: 'provincial_superadmin' } }
const fire = { uid: 'fire', claims: { role: 'agency_admin', agencyId: 'bfp' } }
const police = { uid: 'police', claims: { role: 'agency_admin', agencyId: 'pnp' } }
const key = () => ({ idempotencyKey: crypto.randomUUID(), now: NOW })

async function seed(status: ReportStatus = 'verified', report: Record<string, unknown> = {}) {
  await db.doc('reports/r1').set({
    status,
    municipalityId: 'daet',
    municipalityLabel: 'Daet',
    barangayId: 'Bagasbas',
    reportType: 'fire',
    severity: 'medium',
    description: 'House on fire',
    publicLocation: { lat: 14.1, lng: 122.9 },
    submittedAt: NOW.toMillis() - 60_000,
    ...report,
  })
  await db.doc('report_ops/r1').set({ municipalityId: 'daet', status })
  await db
    .doc('report_private/r1')
    .set({ municipalityId: 'daet', reporterUid: 'c1', contactPhone: '+639171234567' })
  for (const [uid, agencyId, municipalityId] of [
    ['bfp1', 'bfp', 'daet'],
    ['bfp2', 'bfp', 'daet'],
    ['pnp1', 'pnp', 'daet'],
    ['labo1', 'bfp', 'labo'],
  ]) {
    await db.collection('responders').doc(String(uid)).set({
      agencyId,
      municipalityId,
      isActive: true,
      accountStatus: 'active',
      availabilityStatus: 'available',
    })
  }
  for (const id of ['bfp', 'pnp']) {
    await db.collection('agencies').doc(id).set({ displayName: id, shortCode: id.toUpperCase() })
  }
}

const read = async (path: string) => (await db.doc(path).get()).data()
const send = (actor: typeof town | typeof province | typeof fire, responderUid: string, x = {}) =>
  dispatchResponderCore(db, { reportId: 'r1', responderUid, actor, ...x, ...key() })
const setTeam = (uid: string, status: DispatchStatus) =>
  db
    .collection('dispatches')
    .doc('r1_' + uid)
    .update({ status })
const ask = (agencyId = 'bfp') =>
  requestAgencyHelpCore(db, { reportId: 'r1', agencyId, actor: town, ...key() })

let available = false
beforeAll(async () => {
  available = await fetch('http://127.0.0.1:8081').then(
    (response) => response.ok,
    () => false,
  )
})
afterEach(async () => {
  if (!available) return
  for (const collection of await db.listCollections()) await db.recursiveDelete(collection)
})

describe('what each admin level can do', () => {
  const test = (name: string, run: () => Promise<void>) => {
    it(name, async ({ skip }) => {
      if (!available) skip()
      await run()
    })
  }

  describe('province', () => {
    test('sends, hands over and recalls a responder in any town', async () => {
      await seed()
      await send(province, 'bfp1')
      await escalateDispatchCore(db, {
        dispatchId: 'r1_bfp1',
        newResponderUid: 'bfp2',
        actor: province,
        ...key(),
      })
      expect(await read('dispatches/r1_bfp1')).toMatchObject({
        status: 'superseded',
        assignedTo: { uid: 'bfp1' },
        replacedBy: { uid: 'bfp2' },
      })
      expect(await read('dispatches/r1_bfp2')).toMatchObject({ status: 'pending' })
      expect(await read('reports/r1')).toMatchObject({
        status: 'assigned',
        currentDispatchId: 'r1_bfp2',
      })
      await cancelDispatchCore(db, {
        dispatchId: 'r1_bfp2',
        reason: 'admin_error',
        actor: province,
        ...key(),
      })
      expect(await read('reports/r1')).toMatchObject({
        status: 'verified',
        currentDispatchId: null,
      })
    })

    test('may send a neighbouring town to help', async () => {
      await seed()
      await send(province, 'labo1')
      expect(await read('dispatches/r1_labo1')).toMatchObject({
        municipalityId: 'daet',
        assignedTo: { municipalityId: 'labo' },
        incident: { reportType: 'fire', municipalityLabel: 'Daet', barangayId: 'Bagasbas' },
      })
      // The town running the incident can stand the borrowed team down.
      await cancelDispatchCore(db, {
        dispatchId: 'r1_labo1',
        reason: 'admin_error',
        actor: town,
        ...key(),
      })
      expect(await read('dispatches/r1_labo1')).toMatchObject({ status: 'cancelled' })
    })
  })

  describe('town', () => {
    test('cannot send to, or take people from, another town', async () => {
      await seed()
      await expect(send(otherTown, 'labo1')).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(send(town, 'labo1')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    })

    test('people hurt or trapped get the five minute answer time', async () => {
      await seed()
      await db
        .doc('report_ops/r1')
        .update({ triage: { peopleTrapped: true, peopleInjured: false } })
      await send(town, 'bfp1')
      const dispatch = await read('dispatches/r1_bfp1')
      expect(dispatch?.acknowledgementDeadlineAt).toBe(NOW.toMillis() + 5 * 60_000)
    })

    test('closes a finished incident, reopens it and sends again', async () => {
      await seed('resolved')
      await closeReportCore(db, { reportId: 'r1', actor: town, ...key() })
      expect(await read('report_ops/r1')).toMatchObject({ status: 'closed' })
      await reopenReportCore(db, {
        reportId: 'r1',
        reason: 'Fire came back',
        actor: town,
        ...key(),
      })
      await send(town, 'bfp1')
      expect(await read('reports/r1')).toMatchObject({ status: 'assigned' })
    })
  })

  describe('ending an incident early', () => {
    test('a confirmed incident can be closed at any stage, but not without a reason', async () => {
      await seed()
      await send(town, 'bfp1')
      await expect(
        closeReportCore(db, { reportId: 'r1', actor: town, ...key() }),
      ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' })
      const closureSummary = 'False alarm, checked by phone'
      await closeReportCore(db, { reportId: 'r1', closureSummary, actor: town, ...key() })
      expect(await read('reports/r1')).toMatchObject({ status: 'closed', closureSummary })
      expect(await read('dispatches/r1_bfp1')).toMatchObject({ status: 'cancelled' })
    })

    test('an unchecked report is marked not real instead of closed', async () => {
      await seed('new')
      await expect(
        closeReportCore(db, { reportId: 'r1', closureSummary: 'x', actor: town, ...key() }),
      ).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    })
  })

  describe('agency', () => {
    test('sends its own people when a town asks, and the request says so', async () => {
      await seed()
      const { requestId } = await ask()
      const request = await read(`agency_assistance_requests/${requestId}`)
      expect(agencyAssistanceRequestDocSchema.parse(request).incident).toMatchObject({
        reportType: 'fire',
        municipalityLabel: 'Daet',
      })
      expect(JSON.stringify(request)).not.toContain('639171234567')

      await send(fire, 'bfp1', { requestId })
      expect(await read(`agency_assistance_requests/${requestId}`)).toMatchObject({
        status: 'accepted',
        respondedBy: 'fire',
        fulfilledByDispatchIds: ['r1_bfp1'],
      })
      expect(await read('dispatches/r1_bfp1')).toMatchObject({ dispatchedByRole: 'agency_admin' })
    })

    test('cannot act without a request, for another agency, or with other people', async () => {
      await seed()
      await expect(send(fire, 'bfp1')).rejects.toMatchObject({ code: 'FORBIDDEN' })
      const { requestId } = await ask()
      await expect(send(police, 'pnp1', { requestId })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      })
      await expect(send(fire, 'pnp1', { requestId })).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await send(town, 'pnp1')
      await expect(
        cancelDispatchCore(db, {
          dispatchId: 'r1_pnp1',
          reason: 'admin_error',
          actor: fire,
          ...key(),
        }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    })

    test('says no with a reason, and can then be asked again', async () => {
      await seed()
      const { requestId } = await ask()
      await expect(ask()).rejects.toMatchObject({ code: 'CONFLICT' })
      await declineAgencyHelpCore(db, { requestId, reason: 'All out', actor: fire, ...key() })
      expect(await read(`agency_assistance_requests/${requestId}`)).toMatchObject({
        status: 'declined',
        declinedReason: 'All out',
      })
      await expect(send(fire, 'bfp1', { requestId })).rejects.toMatchObject({
        code: 'FAILED_PRECONDITION',
      })
      await expect(ask()).resolves.toMatchObject({ status: 'pending' })
    })

    test('cannot answer a request that ran out of time', async () => {
      await seed()
      const { requestId } = await ask()
      await expect(
        dispatchResponderCore(db, {
          reportId: 'r1',
          responderUid: 'bfp1',
          requestId,
          actor: fire,
          idempotencyKey: crypto.randomUUID(),
          now: Timestamp.fromMillis(NOW.toMillis() + 31 * 60_000),
        }),
      ).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    })

    test('is not asked about a report nobody has checked', async () => {
      await seed('new')
      await expect(ask()).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    })
  })
})

describe('several teams on one incident', () => {
  const test = (name: string, run: () => Promise<void>) => {
    it(name, async ({ skip }) => {
      if (!available) skip()
      await seed()
      await send(town, 'bfp1')
      await setTeam('bfp1', 'on_scene')
      await db.doc('reports/r1').update({ status: 'on_scene' })
      await send(town, 'pnp1')
      await run()
    })
  }
  const lead = () => read('reports/r1')

  test('a second team does not reset the first, and nobody is sent twice', async () => {
    expect(await lead()).toMatchObject({ status: 'on_scene', currentDispatchId: 'r1_bfp1' })
    await expect(send(town, 'pnp1')).rejects.toThrow(/already on this incident/)
  })

  test('the incident stays open until the last team is done', async () => {
    const finish = (uid: string) =>
      db.runTransaction(async (tx) => {
        await mirrorDispatchStatusToReportInTransaction({
          db,
          tx,
          dispatchId: `r1_${uid}`,
          reportId: 'r1',
          afterStatus: 'resolved',
          actorUid: uid,
          actorRole: 'responder',
          nowMillis: NOW.toMillis(),
          correlationId: 'c',
        })
        tx.update(db.collection('dispatches').doc('r1_' + uid), { status: 'resolved' })
      })
    await setTeam('pnp1', 'en_route')
    await finish('bfp1')
    expect(await lead()).toMatchObject({ status: 'en_route', currentDispatchId: 'r1_pnp1' })
    await finish('pnp1')
    expect(await lead()).toMatchObject({ status: 'resolved' })
  })

  test('when the first team is recalled, the other one carries the incident', async () => {
    await cancelDispatchCore(db, {
      dispatchId: 'r1_bfp1',
      reason: 'admin_error',
      actor: town,
      ...key(),
    })
    expect(await lead()).toMatchObject({ status: 'assigned', currentDispatchId: 'r1_pnp1' })
  })

  test('when the other team cannot finish, the first keeps the incident', async () => {
    await setTeam('pnp1', 'en_route')
    await markDispatchUnableToCompleteCore(db, {
      dispatchId: 'r1_pnp1',
      reason: 'Road blocked',
      actor: { uid: 'pnp1', claims: { role: 'responder' } },
      ...key(),
    })
    expect(await lead()).toMatchObject({ status: 'on_scene', currentDispatchId: 'r1_bfp1' })
  })

  test('when the only answer left is a no, the incident needs someone again', async () => {
    await setTeam('bfp1', 'cancelled')
    await db.doc('reports/r1').update({ status: 'assigned', currentDispatchId: 'r1_pnp1' })
    await setTeam('pnp1', 'declined')
    await dispatchMirrorToReportCore({
      db,
      dispatchId: 'r1_pnp1',
      beforeData: { status: 'pending' },
      afterData: { status: 'declined', reportId: 'r1' },
    })
    expect(await lead()).toMatchObject({ status: 'verified', currentDispatchId: null })
  })

  test('closing stands down everyone still working', async () => {
    await db.doc('reports/r1').update({ status: 'resolved' })
    await closeReportCore(db, { reportId: 'r1', actor: town, ...key() })
    expect(await read('dispatches/r1_bfp1')).toMatchObject({ status: 'cancelled' })
    expect(await read('dispatches/r1_pnp1')).toMatchObject({ status: 'cancelled' })
  })
})
