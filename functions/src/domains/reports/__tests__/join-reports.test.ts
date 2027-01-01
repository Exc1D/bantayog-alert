import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'

vi.mock('../../ops/fcm-send.js', () => ({
  sendFcmToResponder: vi.fn(() => Promise.resolve({ warnings: [] })),
  sendFcmToCitizen: vi.fn(() => Promise.resolve({ warnings: [] })),
}))

import { sendFcmToResponder } from '../../ops/fcm-send.js'
import { requestAgencyHelpCore } from '../../dispatches/agency-help.js'
import { dispatchResponderCore } from '../../dispatches/dispatch-responder.js'
import { markHandledCore } from '../../dispatches/mark-handled.js'
import { eraseReporterDetails } from '../../dispatches/responder-brief.js'
import { incidentHistoryCore } from '../incident-history.js'
import { inputSchema, mergeDuplicatesCore } from '../merge-duplicates.js'
import { separateReportCore } from '../separate-report.js'
import { setIncidentPlaceCore } from '../set-incident-place.js'

const db = adminTestDb('join-reports-test')
const START = 1_800_000_000_000
let tick = 0
const key = () => ({
  idempotencyKey: crypto.randomUUID(),
  now: Timestamp.fromMillis(START + ++tick * 1000),
})
const ana = { uid: 'ana', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const SURE = { lat: 14.118, lng: 122.951 }
const ELSEWHERE = { lat: 14.1122, lng: 122.9553 }
const CALM = { peopleTrapped: false, peopleInjured: false, locationConfidence: 'gps' }
const ROOF = {
  ...CALM,
  peopleTrapped: true,
  peopleNeedingHelp: 3,
  vulnerableGroups: ['child'],
  peoplePosition: 'roof',
}

const read = async (path: string) => (await db.doc(path).get()).data()

async function seedReport(
  id: string,
  {
    status = 'new',
    location = SURE,
    severity = 'medium',
    triage = CALM,
    ...ops
  }: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
) {
  await db.doc('reports/' + id).set({
    ...{ status, severity, municipalityId: 'daet', municipalityLabel: 'Daet' },
    ...{ barangayId: 'Bagasbas', reportType: 'flood', description: 'Baha' },
    ...{ publicLocation: location, submittedAt: START - 60_000 },
    ...extra,
  })
  await db.doc('report_ops/' + id).set({ municipalityId: 'daet', status, severity, triage, ...ops })
  await db.doc('report_private/' + id).set({ municipalityId: 'daet', reporterUid: 'citizen' })
}

/** The caller is somewhere else, and says what is near the people. */
const DOUBT = {
  location: ELSEWHERE,
  requiresLocationFollowUp: true,
  nearestLandmark: 'Tapat ng Shell',
}

const send = (reportId = 'r1') =>
  dispatchResponderCore(db, { reportId, responderUid: 'res1', actor: ana, ...key() })
const ask = () =>
  requestAgencyHelpCore(db, { reportId: 'r1', agencyId: 'bfp', actor: ana, ...key() })
const join = (keep: string, ...gone: string[]) => joinAt(undefined, keep, ...gone)
/** With the answer to "Where are the people who need help?" */
const joinAt = (placeFrom: string | undefined, keep: string, ...gone: string[]) =>
  mergeDuplicatesCore(
    db,
    {
      ...{ primaryReportId: keep, duplicateReportIds: gone },
      ...(placeFrom && { placeFrom }),
      idempotencyKey: crypto.randomUUID(),
    },
    { uid: 'ana', claims: { ...ana.claims, role: 'municipal_admin', active: true, auth_time: 0 } },
  )
const separate = (reportId: string) => separateReportCore(db, { reportId, actor: ana, ...key() })
const history = async () =>
  (await incidentHistoryCore(db, { reportId: 'r1', actor: ana, now: key().now })).lines
const team = () => read('dispatches/r1_res1')
const agency = async () => await read('agency_assistance_requests/r1_bfp')

let available = false
beforeAll(async () => {
  available = await fetch('http://127.0.0.1:8081').then(
    (response) => response.ok,
    () => false,
  )
})
beforeEach(async () => {
  if (!available) return
  vi.mocked(sendFcmToResponder).mockClear()
  await db.doc('responders/res1').set({
    ...{ displayName: 'Carlo Nieva', agencyId: 'mdrrmo-daet', municipalityId: 'daet' },
    ...{ isActive: true, accountStatus: 'active', availabilityStatus: 'available' },
  })
  await db.doc('users/ana').set({ displayName: 'Ana Reyes', role: 'municipal_admin' })
  await db.doc('agencies/bfp').set({ displayName: 'BFP', shortCode: 'BFP' })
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

describe('joining a worse report', () => {
  test('tells the team going and the agency asked that people are trapped', async () => {
    await seedReport('r1', { status: 'verified' })
    await seedReport('r2', { triage: ROOF, severity: 'high' })
    await send()
    await ask()
    const before = await agency()
    await join('r1', 'r2')

    const worst = {
      ...{ trapped: true, injured: false, peopleNeedingHelp: 3 },
      ...{ vulnerableGroups: ['child'], peoplePosition: 'roof' },
    }
    expect(await team()).toMatchObject({
      lifeSafety: worst,
      incident: { severity: 'high' },
      tell: { what: ['trapped'] },
    })
    const asked = await agency()
    expect(asked).toMatchObject({
      priority: 'urgent',
      incident: { severity: 'high', lifeSafety: worst },
    })
    expect(asked?.expiresAt).toBeLessThan(Number(before?.expiresAt))
    expect(sendFcmToResponder).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'res1', title: 'People are trapped now' }),
    )
    expect(await read('reports/r1')).toMatchObject({ severity: 'high' })
    expect(await history()).toContainEqual(
      expect.objectContaining({ what: 'merge_duplicates', who: 'Ana Reyes', news: ['trapped'] }),
    )
  })

  test('is known to whoever is sent afterwards, and never on the public report', async () => {
    await seedReport('r1', { status: 'verified' })
    await seedReport('r2', { triage: ROOF })
    await join('r1', 'r2')
    await send()
    expect(await team()).toMatchObject({ lifeSafety: { trapped: true, peopleNeedingHelp: 3 } })
    expect(await team()).not.toHaveProperty('tell')
    expect(JSON.stringify(await read('reports/r1'))).not.toMatch(/trapped|roof|child/i)
  })

  test('keeps the highest count and every group, and never adds counts up', async () => {
    await seedReport('r1', { status: 'verified', triage: { ...ROOF, peopleNeedingHelp: 5 } })
    await seedReport('r2', {
      triage: {
        ...ROOF,
        peopleInjured: true,
        vulnerableGroups: ['pregnant'],
        reporterOnScene: true,
      },
    })
    await seedReport('r3')
    await send()
    await join('r1', 'r2', 'r3')
    const { lifeSafety, tell } = (await team()) ?? {}
    expect(lifeSafety).toMatchObject({
      ...{ trapped: true, injured: true, peopleNeedingHelp: 5 },
      vulnerableGroups: ['child', 'pregnant'],
    })
    // The team has the first caller's number, and that caller is not said to be there.
    expect(lifeSafety).not.toHaveProperty('reporterOnScene')
    expect(tell).toMatchObject({ what: ['hurt'] })
  })

  test('says nothing to the team when nothing they know has changed', async () => {
    await seedReport('r1', { status: 'verified', triage: ROOF })
    await seedReport('r2')
    await send()
    vi.mocked(sendFcmToResponder).mockClear()
    await join('r1', 'r2')
    expect(await team()).not.toHaveProperty('tell')
    expect(sendFcmToResponder).not.toHaveBeenCalled()
  })

  test('is taken back when it is separated again', async () => {
    await seedReport('r1', { status: 'verified' })
    await seedReport('r2', { triage: ROOF, severity: 'high' })
    await seedReport('r3', { triage: { ...CALM, peopleInjured: true } })
    await send()
    await ask()
    await join('r1', 'r2', 'r3')
    await separate('r2')
    expect((await team())?.lifeSafety).toEqual({ trapped: false, injured: true })
    expect(await team()).toMatchObject({ incident: { severity: 'medium' } })
    expect((await team())?.tell?.what).toEqual(['hurt', 'taken_out'])
    expect((await agency())?.incident.lifeSafety).toEqual({ trapped: false, injured: true })
    expect(await read('reports/r1')).toMatchObject({ severity: 'medium' })
    await separate('r3')
    expect(await team()).not.toHaveProperty('lifeSafety')
    expect((await agency())?.incident).not.toHaveProperty('lifeSafety')
    expect(await read('reports/r2')).toMatchObject({ severity: 'high', status: 'new' })
  })

  test('counts for reports that were already joined into the one that goes', async () => {
    await seedReport('r1', { status: 'verified' }, { mediaRefs: ['a'] })
    await seedReport('r2', {}, { mediaRefs: ['b'] })
    await seedReport('r3', { triage: ROOF, severity: 'high' }, { mediaRefs: ['c'] })
    await join('r2', 'r3')
    await join('r1', 'r2')
    expect(await read('reports/r3')).toMatchObject({ mergedInto: 'r1' })
    await send()
    expect(await team()).toMatchObject({ lifeSafety: { trapped: true } })

    await separate('r2')
    expect(await read('reports/r2')).toMatchObject({ severity: 'medium', mediaRefs: ['b'] })
    expect(await read('reports/r1')).toMatchObject({ severity: 'high', mediaRefs: ['a', 'c'] })
    expect(await team()).toMatchObject({ lifeSafety: { trapped: true } })
    await separate('r3')
    expect(await read('reports/r1')).toMatchObject({ severity: 'medium', mediaRefs: ['a'] })
  })
})

describe('what a team told us', () => {
  test('is over when someone dealt with it, but not what they said after', async () => {
    await seedReport('r1', { status: 'verified' })
    await send()
    await db.doc('dispatches/r1_res1').update({ told: { at: 7, words: ['We cannot find it'] } })
    const heard = (toldAt: number) =>
      markHandledCore(db, { kind: 'heard', id: 'r1_res1', toldAt, actor: ana, ...key() })
    await expect(heard(6)).rejects.toThrow('told us more')
    await heard(7)
    expect(await team()).not.toHaveProperty('told')
    expect(await team()).not.toHaveProperty('handledAt')
  })
})

describe('telling the team', () => {
  test('is over when someone says they know, but not for news that came after', async () => {
    await seedReport('r1', { status: 'verified' })
    await seedReport('r2', { triage: ROOF })
    await send()
    await join('r1', 'r2')
    const told = (newsAt: number) =>
      markHandledCore(db, { kind: 'told', id: 'r1_res1', newsAt, actor: ana, ...key() })
    const first = Number((await team())?.tell.at)
    await expect(told(first - 1)).rejects.toThrow('more news')
    await told(first)
    expect(await team()).not.toHaveProperty('tell')
    expect(await team()).not.toHaveProperty('handledAt')
    expect(await history()).toContainEqual(
      expect.objectContaining({ what: 'team_told', who: 'Ana Reyes', team: 'Carlo Nieva' }),
    )
  })

  test('is also due when the town moves the pin', async () => {
    await seedReport('r1', { status: 'verified', ...DOUBT })
    await send()
    await setIncidentPlaceCore(db, {
      ...{ reportId: 'r1', location: SURE, landmark: 'Tapat ng Shell' },
      ...{ actor: ana, ...key() },
    })
    expect((await team())?.tell).toMatchObject({ what: ['place'] })
  })
})

describe('the place of joined reports', () => {
  test('is never taken from a neighbour unless a person says so', async () => {
    await seedReport('r1', { status: 'verified', triage: ROOF, ...DOUBT })
    await seedReport('r2')
    await send()
    await join('r1', 'r2')
    expect((await team())?.incident).toMatchObject({ pin: 'caller', location: ELSEWHERE })
    expect(await team()).not.toHaveProperty('tell')
    expect(await read('report_ops/r1')).toMatchObject({ requiresLocationFollowUp: true })
  })

  test('is not certain any more when trapped people may be somewhere else', async () => {
    for (const [name, where] of Object.entries({ far: { location: ELSEWHERE }, doubt: DOUBT })) {
      await seedReport('r1', { status: 'verified' })
      await seedReport('r2', { triage: ROOF, ...where })
      await send()
      await join('r1', 'r2')
      const { incident, tell } = (await team()) ?? {}
      expect(incident, name).toMatchObject({ pin: 'disputed', location: SURE })
      expect(tell?.what, name).toEqual(expect.arrayContaining(['trapped', 'unsure']))
      expect(await history(), name).toContainEqual(
        expect.objectContaining({ what: 'place_joined', news: expect.arrayContaining(['unsure']) }),
      )
      await separate('r2')
      expect((await team())?.incident, name).toMatchObject({ pin: 'exact', location: SURE })
      expect((await team())?.tell?.what, name).not.toContain('unsure')
      for (const c of await db.listCollections())
        if (!['responders', 'users', 'agencies'].includes(c.id)) await db.recursiveDelete(c)
    }
  })

  test('stays certain when the trapped people are right there', async () => {
    await seedReport('r1', { status: 'verified' })
    await seedReport('r2', { triage: ROOF, location: { ...SURE, lat: SURE.lat + 0.0005 } })
    await join('r1', 'r2')
    expect(await read('report_ops/r1')).toMatchObject({ requiresLocationFollowUp: false })
  })

  test('stays when a person says that they are all there, also after a later join', async () => {
    await seedReport('r1', { status: 'verified' })
    await seedReport('r2', { triage: ROOF, ...DOUBT })
    await seedReport('r3')
    await send()
    await joinAt('r1', 'r1', 'r2')
    const sure = { pin: 'exact', location: SURE, landmark: 'Tapat ng Shell' }
    expect((await team())?.incident).toMatchObject(sure)
    expect(await history()).toContainEqual(
      expect.objectContaining({ what: 'place_kept', who: 'Ana Reyes' }),
    )
    await join('r1', 'r3')
    expect((await team())?.incident).toMatchObject(sure)
  })

  test('is in doubt again when the report with the chosen pin is taken out', async () => {
    await seedReport('r1', { status: 'verified' })
    await seedReport('r2', { triage: ROOF, ...DOUBT })
    await seedReport('r3', { location: ELSEWHERE })
    await joinAt('r3', 'r1', 'r2', 'r3')
    expect((await read('reports/r1'))?.publicLocation).toEqual(ELSEWHERE)
    await separate('r3')
    expect((await read('reports/r1'))?.publicLocation).toEqual(SURE)
    expect(await read('report_ops/r1')).toMatchObject({
      ...{ requiresLocationFollowUp: true, placeDisputed: true },
    })
  })

  test('cannot be chosen from a report whose pin is in doubt, or from another one', async () => {
    await seedReport('r1', { status: 'verified' })
    await seedReport('r2', DOUBT)
    expect(await joinAt('r2', 'r1', 'r2')).toMatchObject({ errorCode: 'failed-precondition' })
    const ids = { primaryReportId: 'r1', duplicateReportIds: ['r2'], ...key() }
    expect(inputSchema.safeParse({ ...ids, placeFrom: 'r9' }).success).toBe(false)
  })

  test('moves with the pin that was chosen inside a joined report', async () => {
    await seedReport('r1', { status: 'verified', ...DOUBT })
    await seedReport('r2', DOUBT)
    await seedReport('r3')
    await joinAt('r3', 'r2', 'r3')
    await joinAt('r2', 'r1', 'r2')
    expect((await read('reports/r1'))?.publicLocation).toEqual(SURE)
  })

  test('is the one a person chose, with its barangay', async () => {
    await seedReport(
      'r1',
      { status: 'verified', triage: ROOF, ...DOUBT },
      { barangayId: 'unknown' },
    )
    await seedReport('r2')
    await send()
    await ask()
    await joinAt('r2', 'r1', 'r2')
    expect((await team())?.incident).toMatchObject({ barangayId: 'Bagasbas' })
    expect((await agency())?.incident).toMatchObject({ barangayId: 'Bagasbas' })
    expect(await history()).toContainEqual(
      expect.objectContaining({ what: 'place_chosen', who: 'Ana Reyes' }),
    )
    const sure = { pin: 'exact', location: SURE, landmark: 'Tapat ng Shell' }
    expect((await team())?.incident).toMatchObject(sure)
    expect((await team())?.tell).toMatchObject({ what: ['place'] })
    expect((await read('reports/r1'))?.publicLocation).toEqual(SURE)

    await separate('r2')
    const old = { pin: 'caller', location: ELSEWHERE, landmark: 'Tapat ng Shell' }
    expect((await team())?.incident).toMatchObject({ ...old, barangayId: 'unknown' })
    expect((await read('reports/r1'))?.publicLocation).toEqual(ELSEWHERE)
    expect((await read('reports/r2'))?.publicLocation).toEqual(SURE)
  })

  test('keeps a sure pin, and adds the words that help to find it', async () => {
    await seedReport('r1', { status: 'verified', nearestLandmark: 'Purok 3' })
    await seedReport('r2', DOUBT)
    await send()
    await join('r1', 'r2')
    expect((await team())?.incident).toMatchObject({
      ...{ pin: 'exact', location: SURE, landmark: 'Purok 3. Tapat ng Shell' },
    })
    await separate('r2')
    expect((await team())?.incident).toMatchObject({ location: SURE, landmark: 'Purok 3' })
  })

  test('stays what a person said, whatever is separated afterwards', async () => {
    const found = { lat: 14.12, lng: 122.96 }
    await seedReport('r1', { status: 'verified', ...DOUBT })
    await seedReport('r2')
    await joinAt('r2', 'r1', 'r2')
    await setIncidentPlaceCore(db, {
      ...{ reportId: 'r1', location: found, landmark: 'Likod ng simbahan' },
      ...{ actor: ana, ...key() },
    })
    await separate('r2')
    expect((await read('reports/r1'))?.publicLocation).toEqual(found)
    expect((await read('report_ops/r1'))?.nearestLandmark).toBe('Likod ng simbahan')
  })

  test('can be put back to any place it had, if nobody changed it meanwhile', async () => {
    await seedReport('r1', { status: 'verified', ...DOUBT })
    await seedReport('r2')
    await joinAt('r2', 'r1', 'r2')
    const buttons = async () =>
      (await history()).flatMap(({ what, putBack }) => (putBack ? [[what, putBack.undo]] : []))
    expect(await buttons()).toEqual([['place_chosen', true]])

    const found = { lat: 14.12, lng: 122.96 }
    await setIncidentPlaceCore(db, {
      ...{ reportId: 'r1', location: found, landmark: 'Simbahan' },
      ...{ actor: ana, ...key() },
    })
    // The first place, from the line where the report came in, and an undo of the last change.
    expect(await buttons()).toEqual([
      ['report_submitted', false],
      ['place_set', true],
    ])
    const { change = '', seen = '' } =
      (await history()).find(({ what }) => what === 'report_submitted')?.putBack ?? {}
    const putBack = (lastSeen: string) =>
      setIncidentPlaceCore(db, {
        ...{ reportId: 'r1', putBack: change, seen: lastSeen },
        ...{ actor: ana, ...key() },
      })
    await expect(putBack(change)).rejects.toThrow('changed again')
    await putBack(seen)
    expect((await read('reports/r1'))?.publicLocation).toEqual(ELSEWHERE)
    expect(await read('report_ops/r1')).toMatchObject({
      ...{ requiresLocationFollowUp: true, nearestLandmark: 'Tapat ng Shell' },
    })
    // Now it is at the first place again, so only the other two are offered, once each.
    expect(await buttons()).toEqual([
      ['place_chosen', false],
      ['place_set', false],
    ])
  })
})

describe('erasing someone whose report was joined', () => {
  test('also takes their words out of the incident that stayed', async () => {
    await seedReport('r1', { status: 'verified', nearestLandmark: 'Purok 3' })
    await seedReport('r2', {
      ...DOUBT,
      triage: { ...ROOF, urgencyReason: 'Si Nena, may sakit' },
    })
    await send()
    await ask()
    await join('r1', 'r2')
    expect(JSON.stringify(await team())).toMatch(/Nena/)
    await eraseReporterDetails(db, 'r2')

    const all = await Promise.all(
      ['report_ops', 'report_events', 'dispatches', 'agency_assistance_requests'].map(
        async (name) => (await db.collection(name).get()).docs.map((d) => d.data()),
      ),
    )
    expect(JSON.stringify(all)).not.toMatch(/Nena|Shell|child/)
    expect(await team()).toMatchObject({
      ...{ lifeSafety: { trapped: true }, incident: { landmark: 'Purok 3' } },
    })
  })
})

describe('somebody who waits for an answer', () => {
  it('waits on the incident that stays, and takes it along when it is taken apart', async () => {
    const waits = { waits: true, since: START, from: ['r2'], notSolved: ['r2'] }
    await seedReport('r1')
    await seedReport('r2', {}, { citizen: waits })
    expect(await join('r1', 'r2')).toMatchObject({ success: true })
    expect((await read('reports/r1'))?.citizen).toEqual(waits)
    expect(await read('reports/r2')).not.toHaveProperty('citizen')

    await separateReportCore(db, { reportId: 'r2', actor: ana, ...key() })
    expect(await read('reports/r1')).not.toHaveProperty('citizen')
    expect((await read('reports/r2'))?.citizen).toEqual(waits)
  })
})
