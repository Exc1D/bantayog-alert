import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'

vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))
vi.mock('../../ops/fcm-send.js', () => ({
  sendFcmToResponder: vi.fn(() => Promise.resolve({ warnings: [] })),
  sendFcmToCitizen: vi.fn(() => Promise.resolve({ warnings: [] })),
}))

import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { answerSosCore } from '../../agency/answer-sos.js'
import { eraseReporterDetails } from '../responder-brief.js'
import { sendFcmToResponder } from '../../ops/fcm-send.js'
import { requestBackupCore } from '../../agency/request-backup.js'
import { triggerSosCore } from '../../agency/trigger-sos.js'
import { officeSeenCore } from '../../ops/office-seen.js'
import { closeReportCore } from '../../reports/close-report.js'
import { incidentHistoryCore } from '../../reports/incident-history.js'
import { mergeDuplicatesCore } from '../../reports/merge-duplicates.js'
import { rejectReportCore } from '../../reports/reject-report.js'
import { reopenReportCore } from '../../reports/reopen-report.js'
import { separateReportCore } from '../../reports/separate-report.js'
import { setIncidentPlaceCore } from '../../reports/set-incident-place.js'
import { acceptDispatchCore } from '../accept-dispatch.js'
import {
  declineAgencyHelpCore,
  requestAgencyHelpCore,
  withdrawAgencyHelpCore,
} from '../agency-help.js'
import { cancelDispatchCore } from '../cancel-dispatch.js'
import { declineDispatchCore } from '../decline-dispatch.js'
import { dispatchResponderCore } from '../dispatch-responder.js'
import { escalateDispatchCore } from '../escalate-dispatch.js'
import { markHandledCore } from '../mark-handled.js'

const db = adminTestDb('admin-control-test')
const START = 1_800_000_000_000
let tick = 0
/** Every action happens a second after the one before. */
const key = () => ({
  idempotencyKey: crypto.randomUUID(),
  now: Timestamp.fromMillis(START + ++tick * 1000),
})

const ana = { uid: 'ana', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const labo = { uid: 'lito', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
const province = { uid: 'pia', claims: { role: 'provincial_superadmin' } }
const fire = { uid: 'fina', claims: { role: 'agency_admin', agencyId: 'bfp' } }
const police = { uid: 'pol', claims: { role: 'agency_admin', agencyId: 'pnp' } }

const read = async (path: string) => (await db.doc(path).get()).data()

async function seedReport(id: string, status: string, extra: Record<string, unknown> = {}) {
  await db
    .collection('reports')
    .doc(id)
    .set({
      status,
      municipalityId: 'daet',
      municipalityLabel: 'Daet',
      barangayId: 'Bagasbas',
      reportType: 'fire',
      severity: 'medium',
      description: 'House on fire',
      publicLocation: { lat: 14.1, lng: 122.9 },
      submittedAt: START - 60_000,
      ...extra,
    })
  await db.collection('report_ops').doc(id).set({ municipalityId: 'daet', status })
  await db
    .collection('report_private')
    .doc(id)
    .set({ municipalityId: 'daet', reporterUid: 'citizen' })
}

async function seed() {
  await seedReport('r1', 'verified')
  for (const [uid, name, agencyId] of [
    ['bfp1', 'Ben Fuego', 'bfp'],
    ['bfp2', 'Berta Fuego', 'bfp'],
    ['bfp3', 'Bong Fuego', 'bfp'],
    ['res1', 'Carlo Nieva', 'mdrrmo-daet'],
  ] as const) {
    await db.collection('responders').doc(uid).set({
      displayName: name,
      agencyId,
      municipalityId: 'daet',
      isActive: true,
      accountStatus: 'active',
      availabilityStatus: 'available',
    })
  }
  for (const [uid, displayName, role] of [
    ['ana', 'Ana Reyes', 'municipal_admin'],
    ['fina', 'Fina Santos', 'agency_admin'],
    ['citizen', 'Secret Citizen', 'citizen'],
  ] as const) {
    await db.collection('users').doc(uid).set({ displayName, role })
  }
  await db.doc('agencies/bfp').set({ displayName: 'BFP', shortCode: 'BFP' })
}

const send = (actor: typeof ana | typeof fire | typeof province, responderUid: string, x = {}) =>
  dispatchResponderCore(db, { reportId: 'r1', responderUid, actor, ...x, ...key() })
const sos = (uid: string, pressedAt?: number) =>
  triggerSosCore(db, {
    dispatchId: `r1_${uid}`,
    ...(pressedAt !== undefined && { pressedAt }),
    actor: { uid, claims: { role: 'responder' } },
    now: key().now,
  })
const onScene = (uid: string) =>
  db
    .collection('dispatches')
    .doc('r1_' + uid)
    .update({ status: 'on_scene' })
const ask = () =>
  requestAgencyHelpCore(db, { reportId: 'r1', agencyId: 'bfp', actor: ana, ...key() })
const history = async (actor: typeof ana | typeof fire) =>
  (await incidentHistoryCore(db, { reportId: 'r1', actor, now: key().now })).lines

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

const test = (name: string, run: () => Promise<void>) => {
  it(name, async ({ skip }) => {
    if (!available) skip()
    await run()
  })
}

describe('an SOS', () => {
  const answer = (actor: typeof ana | typeof police) =>
    answerSosCore(db, { dispatchId: 'r1_res1', outcome: 'safe', actor, ...key() })

  test('stays open when the team is stopped, and when the same person is sent again', async () => {
    await seed()
    await send(ana, 'res1')
    await onScene('res1')
    await sos('res1')
    await cancelDispatchCore(db, {
      dispatchId: 'r1_res1',
      reason: 'admin_error',
      actor: ana,
      ...key(),
    })
    expect(await read('dispatches/r1_res1')).toMatchObject({ status: 'cancelled', sosOpen: true })
    await send(ana, 'res1')
    expect(await read('dispatches/r1_res1')).toMatchObject({
      status: 'pending',
      sosOpen: true,
      sosByUid: 'res1',
    })
  })

  test('is answered once, by whoever is responsible, and can be pressed again', async () => {
    await seed()
    await send(ana, 'res1')
    await onScene('res1')
    await sos('res1')
    await expect(sos('res1')).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    await expect(answer(police)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(answer(labo)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await answer(ana)
    expect(await read('dispatches/r1_res1')).toMatchObject({
      sosOpen: false,
      sosAnsweredBy: 'ana',
    })
    await expect(answer(ana)).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    await sos('res1')
    expect(await read('dispatches/r1_res1')).toMatchObject({ sosOpen: true })
  })

  test('is a new one when they press again after "I am safe", also by a slow phone clock', async () => {
    await seed()
    await send(ana, 'res1')
    await onScene('res1')
    await sos('res1', 1_000)
    // A bad line sends the same press again and again. That uses up no tries.
    for (let i = 0; i < 6; i++) {
      await expect(sos('res1', 1_000)).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    }
    const look = { dispatchId: 'r1_res1', actor: ana }
    await answerSosCore(db, { ...look, outcome: 'seen', ...key() })
    const first = await read('dispatches/r1_res1')
    expect(first).toMatchObject({ sosOpen: true, sosSeenAt: expect.any(Number) })

    await sos('res1', 9_000)
    const second = await read('dispatches/r1_res1')
    expect(second).toMatchObject({ sosOpen: true, sosSeenAt: null })
    expect(second?.sosTriggeredAt).toBeGreaterThan(first?.sosTriggeredAt as number)

    // An answer to the first one must not close the second.
    const answerTo = (sosAt: unknown) =>
      answerSosCore(db, { ...look, outcome: 'help_there', sosAt: Number(sosAt), ...key() })
    await expect(answerTo(first?.sosTriggeredAt)).rejects.toMatchObject({
      code: 'FAILED_PRECONDITION',
    })
    await answerTo(second?.sosTriggeredAt)
    expect(await read('dispatches/r1_res1')).toMatchObject({
      ...{ sosOpen: false, sosOutcome: 'help_there' },
    })
  })
})

describe('asking an agency', () => {
  test('gives five minutes when people are trapped or hurt, thirty when not', async () => {
    await seed()
    const wait = async () => {
      const { requestId } = await ask()
      const request = await read(`agency_assistance_requests/${requestId}`)
      return (Number(request?.expiresAt) - Number(request?.createdAt)) / 60_000
    }
    expect(await wait()).toBe(30)
    await db.recursiveDelete(db.collection('agency_assistance_requests'))
    await db.doc('report_ops/r1').update({ triage: { peopleTrapped: false, peopleInjured: true } })
    expect(await wait()).toBe(5)
  })

  test('an agency whose team said no may send another, or then say no itself', async () => {
    await seed()
    const { requestId } = await ask()
    await send(fire, 'bfp1', { requestId })
    const no = () =>
      declineAgencyHelpCore(db, { requestId, reason: 'All out', actor: fire, ...key() })
    await expect(no()).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    await declineDispatchCore(db, {
      dispatchId: 'r1_bfp1',
      declineReason: 'Truck broken',
      actor: { uid: 'bfp1', claims: { role: 'responder', municipalityId: 'daet' } },
      ...key(),
    })
    await no()
    expect(await read(`agency_assistance_requests/${requestId}`)).toMatchObject({
      status: 'declined',
      declinedReason: 'All out',
    })
  })

  test('the town may take a request back, and ask again later', async () => {
    await seed()
    const { requestId } = await ask()
    const takeBack = (actor: typeof ana | typeof fire) =>
      withdrawAgencyHelpCore(db, { requestId, actor, ...key() })
    await expect(takeBack(labo)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await takeBack(ana)
    expect(await read(`agency_assistance_requests/${requestId}`)).toMatchObject({
      status: 'withdrawn',
      respondedBy: 'ana',
    })
    // Nobody goes for a request that is no longer there.
    await expect(send(fire, 'bfp1', { requestId })).rejects.toMatchObject({
      code: 'FAILED_PRECONDITION',
    })
    await expect(takeBack(ana)).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    expect((await history(fire)).map(({ what }) => what)).toEqual([
      'agency_asked',
      'agency_withdrawn',
    ])
    await ask()
    expect(await read(`agency_assistance_requests/${requestId}`)).toMatchObject({
      status: 'pending',
    })
  })

  test('cannot take back what the agency already answered', async () => {
    await seed()
    const { requestId } = await ask()
    await send(fire, 'bfp1', { requestId })
    await expect(
      withdrawAgencyHelpCore(db, { requestId, actor: province, ...key() }),
    ).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    expect(await read('dispatches/r1_bfp1')).toMatchObject({ status: 'pending' })
  })

  test('stops asking once the incident is closed', async () => {
    await seed()
    const { requestId } = await ask()
    await closeReportCore(db, { reportId: 'r1', closureSummary: 'Out', actor: ana, ...key() })
    expect(await read(`agency_assistance_requests/${requestId}`)).toMatchObject({
      status: 'fulfilled',
    })
  })

  test('the team carries the place, so the agency can see who is near', async () => {
    await seed()
    await send(ana, 'bfp1')
    expect((await read('dispatches/r1_bfp1'))?.incident).toMatchObject({
      location: { lat: 14.1, lng: 122.9 },
    })
  })

  test('is refused for a report that was joined or marked not real', async () => {
    await seed()
    for (const status of ['merged_as_duplicate', 'cancelled_false_report', 'closed']) {
      await db.doc('reports/r1').update({ status })
      await expect(ask()).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
    }
  })
})

describe('"nobody else is needed"', () => {
  test('is for whoever runs the incident', async () => {
    await seed()
    await send(ana, 'res1')
    const { requestId } = await ask()
    const team = { kind: 'team' as const, id: 'r1_res1' }
    const request = { kind: 'request' as const, id: requestId }
    await expect(markHandledCore(db, { ...team, actor: labo, ...key() })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(markHandledCore(db, { ...request, actor: fire, ...key() })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await markHandledCore(db, { ...team, actor: ana, ...key() })
    await markHandledCore(db, { ...request, actor: ana, ...key() })
    expect(await read('dispatches/r1_res1')).toMatchObject({ handledBy: 'ana', status: 'pending' })
    expect(await read(`agency_assistance_requests/${requestId}`)).toMatchObject({
      handledBy: 'ana',
      status: 'pending',
    })
  })
})

describe('an agency whose own team cannot go', () => {
  const MIN = 60_000
  const late = () => Timestamp.fromMillis(key().now.toMillis() + 20 * MIN)
  const no = () =>
    declineDispatchCore(db, {
      dispatchId: 'r1_bfp1',
      declineReason: 'Truck broken',
      actor: { uid: 'bfp1', claims: { role: 'responder', municipalityId: 'daet' } },
      ...key(),
    })

  test('may send another of its people, but only while its own needs help', async () => {
    await seed()
    await send(ana, 'bfp1')
    await expect(send(fire, 'bfp2')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await no()
    await expect(send(police, 'bfp2')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await send(fire, 'bfp2')
    expect(await read('dispatches/r1_bfp1')).toHaveProperty('movedOnAt')
    expect(await read('dispatches/r1_bfp2')).toMatchObject({ dispatchedByRole: 'agency_admin' })
    await expect(send(fire, 'bfp3')).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  test('may send help to its own person in danger', async () => {
    await seed()
    await send(ana, 'bfp1')
    await onScene('bfp1')
    await sos('bfp1')
    await send(fire, 'bfp2')
    expect(await read('dispatches/r1_bfp1')).toMatchObject({ status: 'on_scene', sosOpen: true })
  })

  test('may send another once its silent one is late', async () => {
    await seed()
    await send(ana, 'bfp1')
    const now = late()
    await dispatchResponderCore(db, {
      reportId: 'r1',
      responderUid: 'bfp2',
      actor: fire,
      idempotencyKey: crypto.randomUUID(),
      now,
    })
    expect(await read('dispatches/r1_bfp1')).toMatchObject({ movedOnAt: now.toMillis() })
  })

  test('hears when the town went on without it', async () => {
    await seed()
    await send(ana, 'bfp1')
    await no()
    await send(ana, 'res1')
    expect(await read('dispatches/r1_bfp1')).toMatchObject({ movedOnAt: START + tick * 1000 })
    expect(await read('dispatches/r1_res1')).not.toHaveProperty('movedOnAt')
  })

  test('hears when the town closed the incident', async () => {
    await seed()
    await send(ana, 'bfp1')
    await no()
    await closeReportCore(db, { reportId: 'r1', closureSummary: 'Out', actor: ana, ...key() })
    expect(await read('dispatches/r1_bfp1')).toMatchObject({ movedOnAt: START + tick * 1000 })
  })

  test('can say it has nobody else, and the town still has to decide', async () => {
    await seed()
    await send(ana, 'bfp1')
    await no()
    await markHandledCore(db, { kind: 'team', id: 'r1_bfp1', actor: fire, ...key() })
    const team = await read('dispatches/r1_bfp1')
    expect(team).toHaveProperty('movedOnAt')
    expect(team).not.toHaveProperty('handledAt')
  })
})

test('remembers when the province sent someone', async () => {
  await seed()
  await send(province, 'res1')
  expect(await read('dispatches/r1_res1')).toMatchObject({ sentByProvince: true })
  await send(ana, 'bfp1')
  expect(await read('dispatches/r1_bfp1')).not.toHaveProperty('sentByProvince')
})

describe('undoing a mistake', () => {
  test('a report marked not real goes back to be checked', async () => {
    await seedReport('r1', 'new')
    await rejectReportCore(db, { reportId: 'r1', reason: 'obviously_false', actor: ana, ...key() })
    const open = (actor: typeof ana) =>
      reopenReportCore(db, { reportId: 'r1', reason: 'It was real', actor, ...key() })
    await expect(open(labo)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await open(ana)
    expect(await read('reports/r1')).toMatchObject({ status: 'new' })
    expect(await read('report_ops/r1')).toMatchObject({ status: 'new' })
  })

  test('a joined report becomes its own incident again and takes its photos along', async () => {
    const no = { question: 'q', at: START, is: 'no' }
    await seedReport('r1', 'verified', { mediaRefs: ['a'], reporterRole: 'citizen' })
    await seedReport('r2', 'new', {
      ...{ mediaRefs: ['b'], submittedAt: START - 900_000 },
      ...{ reporterRole: 'citizen', askedAll: { r2: no } },
    })
    await mergeDuplicatesCore(
      db,
      { primaryReportId: 'r1', duplicateReportIds: ['r2'], idempotencyKey: crypto.randomUUID() },
      {
        uid: 'ana',
        claims: { ...ana.claims, role: 'municipal_admin', active: true, auth_time: 0 },
      },
    )
    expect(await read('reports/r1')).toMatchObject({
      mediaRefs: ['a', 'b'],
      firstReportedAt: START - 900_000,
      // One person does not speak for the other, who was never asked.
      askedAll: { r1: { is: 'not_asked' }, r2: no },
    })
    const separate = (actor: typeof ana) =>
      separateReportCore(db, { reportId: 'r2', actor, ...key() })
    await expect(separate(labo)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await separate(ana)
    const report = await read('reports/r2')
    expect(report).toMatchObject({ status: 'new', mediaRefs: ['b'], askedAll: { r2: no } })
    expect(report).not.toHaveProperty('mergedInto')
    expect(await read('report_ops/r2')).toMatchObject({ status: 'new' })
    expect(await read('reports/r1')).toMatchObject({
      mediaRefs: ['a'],
      firstReportedAt: START - 60_000,
      askedAll: { r1: { is: 'not_asked' } },
    })
    await expect(separate(ana)).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
  })
})

describe('the history of an incident', () => {
  test('names who did what, in order, and never the citizen', async () => {
    await seed()
    await send(ana, 'res1')
    const responder = { uid: 'res1', claims: { role: 'responder', municipalityId: 'daet' } }
    await acceptDispatchCore(db, { dispatchId: 'r1_res1', actor: responder, ...key() })
    await requestBackupCore(db, {
      dispatchId: 'r1_res1',
      reason: 'Need a boat',
      actor: responder,
      ...key(),
    })
    await sos('res1')
    await answerSosCore(db, {
      dispatchId: 'r1_res1',
      outcome: 'safe',
      actor: ana,
      ...key(),
    })
    const { requestId } = await ask()
    await declineAgencyHelpCore(db, { requestId, reason: 'All out', actor: fire, ...key() })

    const lines = await history(ana)
    expect(lines.map(({ what, who, team, reason }) => [what, who, team, reason])).toEqual([
      ['report_submitted', undefined, undefined, undefined],
      ['pending', 'Ana Reyes', 'Carlo Nieva', undefined],
      ['accepted', 'Carlo Nieva', 'Carlo Nieva', undefined],
      ['backup_requested', 'Carlo Nieva', 'Carlo Nieva', 'Need a boat'],
      ['sos', 'Carlo Nieva', 'Carlo Nieva', undefined],
      ['sos_answered', 'Ana Reyes', 'Carlo Nieva', 'safe'],
      ['agency_asked', 'Ana Reyes', undefined, undefined],
      ['agency_declined', 'Fina Santos', undefined, 'All out'],
    ])
    expect(JSON.stringify(lines)).not.toContain('Secret Citizen')
  })

  test('shows an agency only its own part, and nothing to anyone else', async () => {
    await seed()
    await send(ana, 'res1')
    await expect(history(fire)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(history(labo)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await ask()
    expect((await history(fire)).map(({ what }) => what)).toEqual(['agency_asked'])
  })
})

describe('the record of an incident', () => {
  const words = async (actor: typeof ana | typeof fire, now = key().now) =>
    (await incidentHistoryCore(db, { reportId: 'r1', actor, now })).lines
      .slice(1)
      .map(({ what, who, team, reason }) => [what, who, team, reason])
  const deadline = async (uid: string) =>
    Number((await read(`dispatches/r1_${uid}`))?.acknowledgementDeadlineAt)

  test('says when someone did not answer, once their time is up', async () => {
    await seed()
    await send(ana, 'bfp1')
    expect(await words(ana)).toEqual([['pending', 'Ana Reyes', 'Ben Fuego', undefined]])
    const end = await deadline('bfp1')
    const later = Timestamp.fromMillis(end + 1000)
    const silent = ['deadline_exceeded', undefined, 'Ben Fuego', undefined]
    expect(await words(ana, later)).toContainEqual(silent)
    // It stays in the record after someone else took over.
    await escalateDispatchCore(db, {
      dispatchId: 'r1_bfp1',
      newResponderUid: 'res1',
      actor: ana,
      idempotencyKey: crypto.randomUUID(),
      now: later,
    })
    expect((await words(ana, later)).map(([what]) => what)).toEqual([
      'pending',
      'deadline_exceeded',
      'handed_over',
    ])
  })

  test('never calls someone silent who answered or was replaced in time', async () => {
    await seed()
    await send(ana, 'bfp1')
    await escalateDispatchCore(db, {
      dispatchId: 'r1_bfp1',
      newResponderUid: 'bfp2',
      actor: ana,
      ...key(),
    })
    await declineDispatchCore(db, {
      dispatchId: 'r1_bfp2',
      declineReason: 'Far away',
      actor: { uid: 'bfp2', claims: { role: 'responder' } },
      ...key(),
    })
    await send(ana, 'res1')
    await acceptDispatchCore(db, {
      dispatchId: 'r1_res1',
      actor: { uid: 'res1' },
      ...key(),
    })
    const later = Timestamp.fromMillis((await deadline('res1')) + 1000)
    expect((await words(ana, later)).map(([what]) => what)).not.toContain('deadline_exceeded')
  })

  test('keeps why it was closed, and who was stopped by that', async () => {
    await seed()
    await send(ana, 'res1')
    await closeReportCore(db, { reportId: 'r1', closureSummary: 'Tapos na', actor: ana, ...key() })
    expect((await words(ana)).slice(1)).toEqual([
      ['closed', 'Ana Reyes', undefined, 'Tapos na'],
      ['cancelled', 'Ana Reyes', 'Carlo Nieva', 'report_closed'],
    ])
  })
})

test('a town can name and call someone it cannot look up, because they are from another town', async () => {
  await seed()
  await db.doc('responders/bfp1').update({ municipalityId: 'labo', phone: '+639171230001' })
  // An older account keeps its number on the user record only.
  await db.doc('responders/bfp2').update({ municipalityId: 'labo' })
  await db.doc('users/bfp2').set({ role: 'responder', phone: '+639171230002' })
  await send(province, 'bfp1')
  expect(await read('dispatches/r1_bfp1')).toMatchObject({
    person: { uid: 'bfp1', name: 'Ben Fuego', phone: '+639171230001' },
  })
  await escalateDispatchCore(db, {
    dispatchId: 'r1_bfp1',
    newResponderUid: 'bfp2',
    actor: province,
    ...key(),
  })
  expect(await read('dispatches/r1_bfp2')).toMatchObject({
    person: { uid: 'bfp2', name: 'Berta Fuego', phone: '+639171230002' },
  })
})

describe('replacing a team', () => {
  const replace = (from: string, newResponderUid: string, actor: typeof ana | typeof fire = ana) =>
    escalateDispatchCore(db, { dispatchId: `r1_${from}`, newResponderUid, actor, ...key() })
  const teams = async () =>
    Object.fromEntries((await db.collection('dispatches').get()).docs.map((d) => [d.id, d.data()]))
  async function seedTwoFireTeams() {
    await seed()
    await db.doc('responders/bfp2').set({
      ...(await read('responders/bfp1')),
      displayName: 'Mia Santos',
    })
  }

  test('keeps a record for each person, and the history names the right one', async () => {
    await seedTwoFireTeams()
    await send(ana, 'bfp1')
    await replace('bfp1', 'bfp2')
    await declineDispatchCore(db, {
      dispatchId: 'r1_bfp2',
      declineReason: 'Far away',
      actor: { uid: 'bfp2', claims: { role: 'responder' } },
      ...key(),
    })
    await send(ana, 'bfp1')

    expect(await teams()).toMatchObject({
      r1_bfp1: { status: 'pending', assignedTo: { uid: 'bfp1' } },
      r1_bfp2: { status: 'declined', assignedTo: { uid: 'bfp2' } },
    })
    const { lines } = await incidentHistoryCore(db, { reportId: 'r1', actor: ana, now: key().now })
    expect(lines.slice(1).map(({ what, team, insteadOf }) => [what, team, insteadOf])).toEqual([
      ['pending', 'Ben Fuego', undefined],
      ['handed_over', 'Mia Santos', 'Ben Fuego'],
      ['declined', 'Mia Santos', undefined],
      ['pending', 'Ben Fuego', undefined],
    ])
  })

  test('names whom they replaced, but not to another agency', async () => {
    await seed()
    await send(ana, 'res1')
    await replace('res1', 'bfp1')
    const instead = async (actor: typeof ana | typeof fire) =>
      (await incidentHistoryCore(db, { reportId: 'r1', actor, now: key().now })).lines.find(
        ({ what }) => what === 'handed_over',
      )
    expect(await instead(ana)).toMatchObject({ team: 'Ben Fuego', insteadOf: 'Carlo Nieva' })
    const theirs = await instead(fire)
    expect(theirs).toMatchObject({ team: 'Ben Fuego' })
    expect(theirs).not.toHaveProperty('insteadOf')
  })

  test('leaves the trouble of the first person with the first person', async () => {
    await seedTwoFireTeams()
    await send(ana, 'bfp1')
    await onScene('bfp1')
    await db.doc('dispatches/r1_bfp1').update({ backupRequestedAt: START })
    await sos('bfp1')
    await replace('bfp1', 'bfp2')
    const { r1_bfp1: first, r1_bfp2: next } = await teams()
    expect(first).toMatchObject({ status: 'superseded', sosOpen: true })
    expect(next).not.toHaveProperty('sosOpen')
    expect(next).not.toHaveProperty('backupRequestedAt')
    expect(next?.dispatchedAt).toBeGreaterThan(first?.dispatchedAt as number)
    expect(await read('reports/r1')).toMatchObject({
      status: 'assigned',
      currentDispatchId: 'r1_bfp2',
    })
  })

  test('refuses someone who is already on the incident', async () => {
    await seedTwoFireTeams()
    await send(ana, 'bfp1')
    await send(ana, 'bfp2')
    await expect(replace('bfp1', 'bfp2')).rejects.toThrow('already on this incident')
  })

  test('the agency still counts as going, so it cannot also say no', async () => {
    await seedTwoFireTeams()
    const { requestId } = await ask()
    await send(fire, 'bfp1', { requestId })
    await replace('bfp1', 'bfp2', fire)
    await expect(
      declineAgencyHelpCore(db, { requestId, reason: 'All out', actor: fire, ...key() }),
    ).rejects.toThrow('already accepted')
  })
})

describe('when an office was last seen', () => {
  test('a town leaves its own time, and only the province reads them', async () => {
    await officeSeenCore(db, { actor: ana, now: Timestamp.fromMillis(START) })
    const forTown = await officeSeenCore(db, { actor: labo, now: Timestamp.fromMillis(START + 5) })
    expect(forTown.towns).toEqual({})
    const { towns } = await officeSeenCore(db, { actor: province, now: key().now })
    expect(towns).toEqual({ daet: START, labo: START + 5 })
  })

  test('an agency leaves its own time, for the towns and the province that ask it', async () => {
    const forAgency = await officeSeenCore(db, {
      ...{ actor: fire, now: Timestamp.fromMillis(START) },
    })
    expect(forAgency).toEqual({ towns: {}, agencies: {}, notes: [] })
    const id = fire.claims.agencyId
    for (const actor of [ana, province]) {
      expect((await officeSeenCore(db, { actor, now: key().now })).agencies).toEqual({
        [id]: START,
      })
    }
  })
})

describe('a place that is not where the people are', () => {
  const FOUND = { lat: 14.2, lng: 122.8 }
  const elsewhere = () =>
    db.doc('report_ops/r1').update({
      requiresLocationFollowUp: true,
      nearestLandmark: 'Tapat ng Shell',
      triage: {
        peopleTrapped: true,
        peopleInjured: false,
        vulnerableGroups: ['child'],
        locationConfidence: 'approximate',
        reporterOnScene: false,
      },
    })
  const setPlace = (actor: typeof ana | typeof fire, change: { location?: typeof FOUND } = {}) =>
    setIncidentPlaceCore(db, {
      reportId: 'r1',
      landmark: 'Likod ng simbahan',
      actor,
      ...change,
      ...key(),
    })
  const agencyCopy = async () => (await read('agency_assistance_requests/r1_bfp'))?.incident
  const teamCopy = async () => (await read('dispatches/r1_res1'))?.incident

  test('tells the agency and the team, who cannot read the report', async () => {
    await seed()
    await elsewhere()
    await ask()
    await send(ana, 'res1')
    const warned = { pin: 'caller', landmark: 'Tapat ng Shell' }
    expect(await agencyCopy()).toMatchObject(warned)
    expect(await teamCopy()).toMatchObject(warned)
  })

  test('moves the pin everywhere once the town knows better, and tells who is going', async () => {
    await seed()
    await elsewhere()
    await ask()
    await send(ana, 'res1')
    vi.mocked(sendFcmToResponder).mockClear()
    await setPlace(ana, { location: FOUND })

    const moved = { pin: 'exact', landmark: 'Likod ng simbahan', location: FOUND }
    expect(await agencyCopy()).toMatchObject(moved)
    expect(await teamCopy()).toMatchObject(moved)
    expect((await read('reports/r1'))?.publicLocation).toEqual(FOUND)
    expect(await read('report_ops/r1')).toMatchObject({
      requiresLocationFollowUp: false,
      nearestLandmark: 'Likod ng simbahan',
      municipalityId: 'daet',
    })
    expect(sendFcmToResponder).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'res1', title: 'The place has changed' }),
    )
    const { lines } = await incidentHistoryCore(db, { reportId: 'r1', actor: ana, now: key().now })
    expect(lines).toContainEqual(
      expect.objectContaining({
        what: 'place_set',
        who: 'Ana Reyes',
        reason: 'Likod ng simbahan',
      }),
    )
  })

  test('can be put back exactly as it was, doubt and words too, but only the last change', async () => {
    await seed()
    await elsewhere()
    await ask()
    await send(ana, 'res1')
    const putBack = (event: string) =>
      setIncidentPlaceCore(db, { reportId: 'r1', putBack: event, actor: province, ...key() })
    const first = await setPlace(ana, { location: FOUND })
    const read1 = await incidentHistoryCore(db, { reportId: 'r1', actor: ana, now: key().now })
    const line = read1.lines.find(({ what }) => what === 'place_set')
    expect(line?.putBack).toMatchObject({ change: first.eventId, undo: true })
    expect(line?.movedKm).toBeCloseTo(15.5, 0)

    const back = await putBack(first.eventId)
    const old = { pin: 'caller', landmark: 'Tapat ng Shell', location: { lat: 14.1, lng: 122.9 } }
    expect(await agencyCopy()).toMatchObject(old)
    expect(await teamCopy()).toMatchObject(old)
    expect((await read('reports/r1'))?.publicLocation).toEqual(old.location)
    expect((await read('report_ops/r1'))?.requiresLocationFollowUp).toBe(true)
    const read2 = await incidentHistoryCore(db, { reportId: 'r1', actor: ana, now: key().now })
    expect(read2.lines.at(-1)).toMatchObject({ what: 'place_put_back' })
    // Undoing it is done. What was undone can be had again from its own line.
    expect(read2.lines.at(-1)).not.toHaveProperty('putBack')
    expect(read2.lines.find(({ what }) => what === 'place_set')?.putBack).toEqual({
      ...{ change: back.eventId, seen: back.eventId, undo: false },
    })

    await setPlace(ana)
    await expect(putBack(first.eventId)).rejects.toThrow('changed again')
    await expect(putBack(back.eventId)).rejects.toThrow('changed again')
  })

  test('stays in doubt when only the words are known', async () => {
    await seed()
    await elsewhere()
    await ask()
    await setPlace(ana)
    expect(await agencyCopy()).toMatchObject({ pin: 'caller', landmark: 'Likod ng simbahan' })
    expect((await read('reports/r1'))?.publicLocation).toEqual({ lat: 14.1, lng: 122.9 })
  })

  test('is only for the town and the province to say', async () => {
    await seed()
    await expect(setPlace(labo)).rejects.toThrow('not in your municipality')
    await expect(setPlace(fire)).rejects.toThrow('not in your municipality')
    await db.doc('reports/r1').update({ status: 'closed' })
    await expect(setPlace(ana)).rejects.toThrow('already closed')
  })

  test('forgets the words of someone who asked to be erased', async () => {
    await seed()
    await elsewhere()
    await ask()
    await send(ana, 'res1')
    await setPlace(ana, { location: FOUND })
    await eraseReporterDetails(db, 'r1')
    const { lines } = await incidentHistoryCore(db, { reportId: 'r1', actor: ana, now: key().now })
    const line = lines.find(({ what }) => what === 'place_set')
    expect(line).toMatchObject({ who: 'Ana Reyes' })
    expect(line).not.toHaveProperty('reason')
    const events = await db.collection('report_events').where('reportId', '==', 'r1').get()
    expect(JSON.stringify(events.docs.map((d) => d.data()))).not.toMatch(/Shell|simbahan/)
    expect((await read('report_ops/r1'))?.nearestLandmark).toBe('')
    expect(await teamCopy()).not.toHaveProperty('landmark')
    const copy = await agencyCopy()
    expect(copy).not.toHaveProperty('landmark')
    expect(copy.lifeSafety).toEqual({ trapped: true, injured: false })
    expect(copy.description).toBe('House on fire')
  })
})
