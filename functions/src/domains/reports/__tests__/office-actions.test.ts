import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'

vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))
vi.mock('../../ops/fcm-send.js', () => ({
  sendFcmToResponder: vi.fn(() => Promise.resolve({ warnings: [] })),
  sendFcmToCitizen: vi.fn(() => Promise.resolve({ warnings: [] })),
}))

import { placeFromOps } from '@bantayog/shared-validators'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { dispatchResponderCore } from '../../dispatches/dispatch-responder.js'
import { updateTeamCore } from '../../dispatches/update-team.js'
import { sendFcmToResponder } from '../../ops/fcm-send.js'
import { correctIncidentCore } from '../correct-incident.js'
import { incidentHistoryCore } from '../incident-history.js'
import { logCallCore } from '../log-call.js'
import { setCallerNumberCore } from '../set-caller-number.js'

const db = adminTestDb('office-actions-test')
let tick = 0
const key = () => ({
  idempotencyKey: crypto.randomUUID(),
  now: Timestamp.fromMillis(1_800_000_000_000 + ++tick * 1000),
})
const daet = { uid: 'dina', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const labo = { uid: 'lito', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
const police = { uid: 'pol', claims: { role: 'agency_admin', agencyId: 'pnp' } }
const read = async (path: string) => (await db.doc(path).get()).data()

const CALL = {
  municipalityId: 'daet',
  reportType: 'flood' as const,
  severity: 'high' as const,
  description: 'Water is up to the roof.',
  landmark: 'Behind the market',
  barangayId: 'Bagasbas',
  callerPhone: '+639171234567',
  trapped: true,
  hurt: false,
  people: 4,
}
const logCall = (
  change: Partial<typeof CALL> & { location?: { lat: number; lng: number } } = {},
  actor = daet,
) => logCallCore(db, { ...CALL, ...change, actor, ...key() })

beforeEach(async () => {
  vi.mocked(sendFcmToResponder).mockClear()
  // Else a second run within minutes is refused.
  await db.recursiveDelete(db.collection('rate_limits'))
  await db.doc('municipalities/daet').set({ id: 'daet', label: 'Daet' })
  await db.doc('users/dina').set({ displayName: 'Dina Cruz', role: 'municipal_admin' })
  await db.doc('responders/carlo').set({
    displayName: 'Carlo Nieva',
    agencyId: 'mdrrmo-daet',
    municipalityId: 'daet',
    isActive: true,
    accountStatus: 'active',
    availabilityStatus: 'available',
  })
})

describe('writing down a call', () => {
  it('makes an incident like any other, with the number to call back', async () => {
    const { reportId } = await logCall()

    expect(await read(`reports/${reportId}`)).toMatchObject({
      municipalityId: 'daet',
      municipalityLabel: 'Daet',
      barangayId: 'Bagasbas',
      status: 'new',
      reportType: 'flood',
      severity: 'high',
      visibilityClass: 'internal',
    })
    expect(await read(`report_ops/${reportId}`)).toMatchObject({
      nearestLandmark: 'Behind the market',
      requiresLocationFollowUp: true,
      triage: { peopleTrapped: true, peopleInjured: false, peopleNeedingHelp: 4 },
    })
    expect((await read(`report_private/${reportId}`))?.contactPhone).toBe('+639171234567')
  })

  it('never says that the pin is where the caller is', async () => {
    const placeOf = async (location?: { lat: number; lng: number }) => {
      const { reportId } = await logCall(location && { location })
      return placeFromOps(await read(`report_ops/${reportId}`)).pin
    }
    expect(await placeOf()).toBe('town')
    expect(await placeOf({ lat: 14.11, lng: 122.95 })).toBe('exact')
  })

  it('says in the history who wrote it down', async () => {
    const { reportId } = await logCall()
    const { lines } = await incidentHistoryCore(db, { reportId, actor: daet, ...key() })
    expect(lines).toMatchObject([{ what: 'report_submitted', who: 'Dina Cruz' }])
  })

  it('makes one incident when the same call is sent twice', async () => {
    const once = { ...CALL, actor: daet, ...key() }
    const first = await logCallCore(db, once)
    expect(await logCallCore(db, once)).toEqual(first)
  })

  it('refuses a town that is not theirs', async () => {
    await expect(logCall({}, labo)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})

async function sendCarlo(call: Partial<typeof CALL> = {}) {
  const { reportId } = await logCall(call)
  await db.collection('reports').doc(reportId).update({ status: 'verified' })
  const { dispatchId } = await dispatchResponderCore(db, {
    ...{ reportId, responderUid: 'carlo', actor: daet },
    ...key(),
  })
  vi.mocked(sendFcmToResponder).mockClear()
  return { reportId, dispatchId }
}

describe('correcting what it is', () => {
  it('changes every copy and tells whoever is going', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    await correctIncidentCore(db, {
      ...{ reportId, reportType: 'fire', severity: 'medium', actor: daet },
      ...key(),
    })

    expect(await read(`reports/${reportId}`)).toMatchObject({
      reportType: 'fire',
      severity: 'medium',
      opsChangedAt: expect.any(Number),
    })
    expect(await read(`report_ops/${reportId}`)).toMatchObject({
      reportType: 'fire',
      severity: 'medium',
    })
    expect((await read(`dispatches/${dispatchId}`))?.incident).toMatchObject({
      reportType: 'fire',
      severity: 'medium',
      landmark: 'Behind the market',
    })
    expect(sendFcmToResponder).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'carlo', body: expect.stringContaining('Fire in Bagasbas') }),
    )
    const { lines } = await incidentHistoryCore(db, { reportId, actor: daet, ...key() })
    expect(lines).toContainEqual(
      expect.objectContaining({ what: 'facts_corrected', who: 'Dina Cruz' }),
    )
  })

  const correct = (
    reportId: string,
    people?: { trapped?: boolean; hurt?: boolean; count?: number | null },
  ) =>
    correctIncidentCore(db, {
      ...{ reportId, reportType: 'flood', severity: 'high', actor: daet },
      ...(people && { people }),
      ...key(),
    })

  it('corrects who is in danger, in every copy, and says that first', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    await correct(reportId, { trapped: true, hurt: true, count: 9 })
    const life = { trapped: true, injured: true, peopleNeedingHelp: 9 }
    expect((await read(`dispatches/${dispatchId}`))?.lifeSafety).toMatchObject(life)
    expect(await read(`dispatches/${dispatchId}`)).toMatchObject({ tell: { what: ['hurt'] } })
    expect(sendFcmToResponder).toHaveBeenLastCalledWith(
      expect.objectContaining({ uid: 'carlo', title: 'People are hurt now' }),
    )
    const { lines } = await incidentHistoryCore(db, { reportId, actor: daet, ...key() })
    expect(lines.find(({ what }) => what === 'facts_corrected')?.reason).toContain(
      '4 people trapped',
    )
  })

  it('takes nobody for trapped any more, whoever of the callers said so', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    await db
      .collection('report_ops')
      .doc(reportId)
      .update({
        joined: {
          other: {
            ...{ severity: 'high', place: { landmark: '', doubt: false } },
            triage: { peopleTrapped: true, peopleInjured: true, peopleNeedingHelp: 7 },
          },
        },
      })
    await correct(reportId, { trapped: false, hurt: true, count: 2 })
    expect((await read(`dispatches/${dispatchId}`))?.lifeSafety).toMatchObject({
      ...{ trapped: false, injured: true, peopleNeedingHelp: 2 },
    })
    await correct(reportId, { trapped: false, hurt: false, count: null })
    expect((await read(`dispatches/${dispatchId}`))?.lifeSafety).toBeUndefined()
  })

  it('changes only what is different, so two offices can correct it at once', async () => {
    const { reportId } = await sendCarlo()
    const ops = db.collection('report_ops').doc(reportId)
    const triage = { peopleTrapped: false, peopleInjured: false, peopleNeedingHelp: 7 }
    await ops.update({ joined: { other: { severity: 'high', triage } } })
    await correct(reportId, { hurt: true })
    expect(await read(`report_ops/${reportId}`)).toMatchObject({
      triage: { peopleTrapped: true, peopleInjured: true, peopleNeedingHelp: 4 },
      joined: { other: { triage: { peopleNeedingHelp: 7 } } },
    })
    await correct(reportId, { count: null })
    const after = await read(`report_ops/${reportId}`)
    expect(after).toMatchObject({ triage: { peopleTrapped: true, peopleInjured: true } })
    expect(JSON.stringify(after)).not.toContain('peopleNeedingHelp')
  })

  it('keeps what is known about the people when only the kind is corrected', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    await correct(reportId)
    expect((await read(`dispatches/${dispatchId}`))?.lifeSafety).toMatchObject({
      ...{ trapped: true, peopleNeedingHelp: 4 },
    })
  })

  it('refuses another town, and an incident that is over', async () => {
    const { reportId } = await logCall()
    const fix = (actor: typeof daet) =>
      correctIncidentCore(db, { reportId, reportType: 'fire', severity: 'low', actor, ...key() })
    await expect(fix(labo)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await db.collection('reports').doc(reportId).update({ status: 'closed' })
    await expect(fix(daet)).rejects.toMatchObject({ code: 'FAILED_PRECONDITION' })
  })
})

describe('the number of the caller', () => {
  const setNumber = (reportId: string, phone: string | null, actor = daet) =>
    setCallerNumberCore(db, { reportId, phone, actor, ...key() })

  it('is corrected for the office and for whoever is going, and the history never has it', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    await setNumber(reportId, '+639179999999')
    expect((await read(`report_private/${reportId}`))?.contactPhone).toBe('+639179999999')
    expect(await read(`dispatch_contacts/${dispatchId}`)).toMatchObject({
      phone: '+639179999999',
      words: CALL.description,
    })
    const history = await incidentHistoryCore(db, { reportId, actor: daet, ...key() })
    expect(history.lines).toContainEqual(
      expect.objectContaining({ what: 'number_set', who: 'Dina Cruz' }),
    )
    expect(JSON.stringify(history)).not.toContain('9179999999')
  })

  it('can be put back after a slip, also for whoever is going', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    const known = () => read(`report_private/${reportId}`)
    await setNumber(reportId, null)
    expect(await known()).toMatchObject({ contactPhone: null, phonesBefore: [CALL.callerPhone] })
    await setNumber(reportId, CALL.callerPhone)
    expect(await known()).toMatchObject({ contactPhone: CALL.callerPhone, phonesBefore: [] })
    expect((await read(`dispatch_contacts/${dispatchId}`))?.phone).toBe(CALL.callerPhone)
    await setNumber(reportId, '+639179999999')
    expect((await known())?.phonesBefore).toEqual([CALL.callerPhone])
    // The new one is a stranger's: the first one was right after all.
    await setNumber(reportId, null)
    expect((await known())?.phonesBefore).toEqual(['+639179999999', CALL.callerPhone])
    for (const last of [1, 2, 3]) await setNumber(reportId, `+63917888888${String(last)}`)
    // However often it is changed, the number they gave themselves is not lost.
    expect((await known())?.phonesBefore).toEqual([
      '+639178888882',
      '+639178888881',
      CALL.callerPhone,
    ])
  })

  it('can be a landline, and whoever is going can call it too', async () => {
    const landline = '+63547211216'
    const { reportId, dispatchId } = await sendCarlo({ callerPhone: landline })
    expect((await read(`report_private/${reportId}`))?.contactPhone).toBe(landline)
    expect((await read(`dispatch_contacts/${dispatchId}`))?.phone).toBe(landline)
  })

  it('does not go to a team that has finished', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    await db.collection('dispatches').doc(dispatchId).update({ status: 'resolved' })
    await setNumber(reportId, null)
    expect((await read(`report_private/${reportId}`))?.contactPhone).toBeNull()
    expect((await read(`dispatch_contacts/${dispatchId}`))?.phone).toBe(CALL.callerPhone)
  })

  it('stays gone once they asked to be forgotten, and is not for another town', async () => {
    const { reportId } = await logCall()
    await expect(setNumber(reportId, '+639179999999', labo)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await db.collection('reports').doc(reportId).update({ submittedBy: 'citizen_deleted' })
    await expect(setNumber(reportId, '+639179999999')).rejects.toMatchObject({
      code: 'FAILED_PRECONDITION',
    })
  })
})

describe('a team that answers on the radio', () => {
  it('goes through every step in between, in the name of whoever wrote it down', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    await updateTeamCore(db, { dispatchId, to: 'on_scene', actor: daet, ...key() })

    expect(await read(`dispatches/${dispatchId}`)).toMatchObject({
      status: 'on_scene',
      acceptedAt: expect.any(Number),
      enRouteAt: expect.any(Number),
    })
    expect((await read(`reports/${reportId}`))?.status).toBe('on_scene')
    const { lines } = await incidentHistoryCore(db, { reportId, actor: daet, ...key() })
    expect(lines.find((line) => line.what === 'on_scene')).toMatchObject({
      who: 'Dina Cruz',
      team: 'Carlo Nieva',
    })
  })

  it('needs a word on how it ended, and then finishes the incident', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    const end = (summary?: string) =>
      updateTeamCore(db, {
        ...{ dispatchId, to: 'resolved', actor: daet },
        ...(summary && { summary }),
        ...key(),
      })
    await expect(end()).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' })
    expect((await read(`dispatches/${dispatchId}`))?.status).toBe('pending')
    await end('Everyone is out.')
    expect(await read(`dispatches/${dispatchId}`)).toMatchObject({
      status: 'resolved',
      resolutionSummary: 'Everyone is out.',
    })
    expect((await read(`reports/${reportId}`))?.status).toBe('resolved')
  })

  const tell = (dispatchId: string, to: 'needs_help' | 'cannot', reason?: string) =>
    updateTeamCore(db, { dispatchId, to, actor: daet, ...(reason && { reason }), ...key() })

  it('asks for more help, as if they had tapped it themselves', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    await expect(tell(dispatchId, 'needs_help')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' })
    await tell(dispatchId, 'needs_help', 'Ambulance')
    expect(await read(`dispatches/${dispatchId}`)).toMatchObject({
      ...{ status: 'accepted', backupReason: 'Ambulance', helpOpen: true },
      backupRequestedAt: expect.any(Number),
    })
    const { lines } = await incidentHistoryCore(db, { reportId, actor: daet, ...key() })
    expect(lines.find(({ what }) => what === 'backup_requested')?.who).toBe('Dina Cruz')
  })

  it('lets a team stop, and frees the incident for another one', async () => {
    const { reportId, dispatchId } = await sendCarlo()
    await updateTeamCore(db, { dispatchId, to: 'en_route', actor: daet, ...key() })
    await tell(dispatchId, 'cannot', 'The road is blocked')
    expect(await read(`dispatches/${dispatchId}`)).toMatchObject({
      ...{ status: 'unable_to_complete', unableToCompleteReason: 'The road is blocked' },
    })
    expect((await read(`reports/${reportId}`))?.status).toBe('verified')
  })

  it('takes a no from a team that had not answered yet', async () => {
    const { dispatchId } = await sendCarlo()
    await tell(dispatchId, 'cannot', 'Too far away')
    expect(await read(`dispatches/${dispatchId}`)).toMatchObject({
      ...{ status: 'declined', declineReason: 'Too far away' },
    })
  })

  it('refuses whoever neither runs the incident nor the team', async () => {
    const { dispatchId } = await sendCarlo()
    for (const actor of [labo, police]) {
      await expect(
        updateTeamCore(db, { dispatchId, to: 'en_route', actor, ...key() }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }
  })
})
