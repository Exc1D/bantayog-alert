import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore'
import {
  lifeSafetyFromTriage,
  msisdnPhSchema,
  placeFromOps,
  type DispatchLifeSafety,
  type ReportPlace,
} from '@bantayog/shared-validators'

/**
 * What the assigned responder needs from the report but cannot read:
 * report_private and report_ops are admin-only by rules.
 *
 * lifeSafety and place are copied onto the dispatch. reporterPhone must not be: agency
 * admins can read dispatches. It goes through writeDispatchContact.
 */
export interface ResponderBrief {
  /** null: no number was given, or it was erased. */
  reporterPhone: string | null
  lifeSafety?: DispatchLifeSafety
  place: ReportPlace
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined
}

export function buildResponderBrief(privateData: unknown, opsData: unknown): ResponderBrief {
  const phone = msisdnPhSchema.safeParse(asRecord(privateData)?.contactPhone)
  const brief: ResponderBrief = {
    reporterPhone: phone.success ? phone.data : null,
    place: placeFromOps(opsData),
  }

  const lifeSafety = lifeSafetyFromTriage(asRecord(opsData)?.triage)
  if (lifeSafety) brief.lifeSafety = lifeSafety

  return brief
}

/** Transaction read: call before the transaction's first write. */
export async function readResponderBrief(
  tx: Transaction,
  db: Firestore,
  reportId: string,
): Promise<ResponderBrief> {
  const [privateSnap, opsSnap] = await Promise.all([
    tx.get(db.collection('report_private').doc(reportId)),
    tx.get(db.collection('report_ops').doc(reportId)),
  ])
  return buildResponderBrief(privateSnap.data(), opsSnap.data())
}

/** Who is coming and how to call them. */
export interface SentPerson {
  uid: string
  name?: string
  phone?: string
}

const filled = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

/**
 * Copied onto the dispatch, because whoever runs the incident must be able to
 * call the person who is coming, and may not read staff of another town.
 * Transaction read: call before the transaction's first write.
 */
export async function readSentPerson(
  tx: Transaction,
  db: Firestore,
  uid: string,
): Promise<SentPerson> {
  const [responder, user] = await Promise.all([
    tx.get(db.collection('responders').doc(uid)),
    // Older accounts keep the number only here.
    tx.get(db.collection('users').doc(uid)),
  ])
  const name = filled(responder.data()?.displayName) ?? filled(user.data()?.displayName)
  const phone = filled(responder.data()?.phone) ?? filled(user.data()?.phone)
  return { uid, ...(name && { name }), ...(phone && { phone }) }
}

/**
 * Stores the reporter's number where only the assigned responder can read it
 * (dispatch_contacts in firestore.rules). Always written, even without a
 * number: a repeat dispatch to the same responder reuses the dispatch ID and
 * must not keep an old one.
 */
export function writeDispatchContact(
  tx: Transaction,
  db: Firestore,
  contact: { dispatchRef: DocumentReference; reportId: string; responderUid: string } & Pick<
    ResponderBrief,
    'reporterPhone'
  >,
): void {
  tx.set(db.collection('dispatch_contacts').doc(contact.dispatchRef.id), {
    reportId: contact.reportId,
    responderUid: contact.responderUid,
    phone: contact.reporterPhone,
    schemaVersion: 1,
  })
}

/**
 * Erasure and retention: remove what the reporter gave us beyond
 * report_private. Call it wherever report_private.contactPhone is nulled.
 *
 * report_ops.triage loses the citizen's own words (urgencyReason can name or
 * describe people) and vulnerableGroups (health status: pregnant, PWD). The
 * operational fields stay so the incident record still shows the rescue.
 * The landmark goes for the same reason: "in front of Nena's house".
 *
 * The responder's copy of the callback number goes, including the one that
 * dispatches held before dispatch_contacts existed. The life-safety copy keeps
 * only its yes/no flags; lifeSafety stays an object because deployed responder
 * apps parse it as one.
 */
export async function eraseReporterDetails(db: Firestore, reportId: string): Promise<void> {
  const opsRef = db.collection('report_ops').doc(reportId)
  const ops = (await opsRef.get()).data()
  if (ops?.nearestLandmark) await opsRef.update({ nearestLandmark: '' })
  const triage = asRecord(ops?.triage)
  if (triage && SENSITIVE_TRIAGE_FIELDS.some((field) => field in triage)) {
    // Rewrite the map rather than FieldValue.delete(): same result, and it
    // runs unchanged against the rules-unit-testing client in tests.
    await opsRef.update({ triage: without(triage, SENSITIVE_TRIAGE_FIELDS) })
  }

  // The history repeats those words, and keeps the old ones to put back.
  const events = await db.collection('report_events').where('reportId', '==', reportId).get()
  for (const event of events.docs) {
    const before = asRecord(event.data().before)
    if (before) await event.ref.update({ reason: null, before: { ...before, landmark: '' } })
  }

  const contacts = await db.collection('dispatch_contacts').where('reportId', '==', reportId).get()
  for (const contact of contacts.docs) await contact.ref.update({ phone: null })

  const dispatches = await db.collection('dispatches').where('reportId', '==', reportId).get()
  for (const dispatch of dispatches.docs) {
    const data = dispatch.data()
    const update: Record<string, unknown> = {}
    if (data.reporterContactPhone != null) update.reporterContactPhone = null
    const lifeSafety = onlyFlags(data.lifeSafety)
    if (lifeSafety) update.lifeSafety = lifeSafety
    const incident = asRecord(data.incident)
    if (incident && 'landmark' in incident) update.incident = without(incident, ['landmark'])
    if (Object.keys(update).length > 0) await dispatch.ref.update(update)
  }

  const requests = await db
    .collection('agency_assistance_requests')
    .where('reportId', '==', reportId)
    .get()
  for (const request of requests.docs) {
    const incident = asRecord(request.data().incident)
    if (!incident) continue
    const lifeSafety = onlyFlags(incident.lifeSafety)
    await request.ref.update({
      incident: { ...without(incident, ['landmark']), ...(lifeSafety && { lifeSafety }) },
    })
  }
}

const without = (record: Record<string, unknown>, keys: readonly string[]) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)))

/** The yes/no flags of a life-safety copy, or nothing when there is no more to remove. */
function onlyFlags(value: unknown): { trapped: boolean; injured: boolean } | undefined {
  const lifeSafety = asRecord(value)
  if (!lifeSafety || Object.keys(lifeSafety).every((key) => LIFE_SAFETY_FLAGS.has(key))) {
    return undefined
  }
  return { trapped: lifeSafety.trapped === true, injured: lifeSafety.injured === true }
}

const LIFE_SAFETY_FLAGS = new Set(['trapped', 'injured'])
const SENSITIVE_TRIAGE_FIELDS: readonly string[] = ['urgencyReason', 'vulnerableGroups']
