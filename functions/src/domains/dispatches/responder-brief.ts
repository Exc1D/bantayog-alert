import type {
  DocumentReference,
  Firestore,
  QuerySnapshot,
  Transaction,
} from 'firebase-admin/firestore'
import {
  lifeSafetyFromOps,
  phoneToCallSchema,
  placeFromOps,
  type DispatchLifeSafety,
  type ReportPlace,
} from '@bantayog/shared-validators'

/**
 * What the assigned responder needs from the report but cannot read:
 * report_private and report_ops are admin-only by rules.
 *
 * lifeSafety and place are copied onto the dispatch. reporterPhone and callerWords must
 * not be: agency admins can read dispatches. They go through writeDispatchContact.
 */
export interface ResponderBrief {
  /** null: no number was given, or it was erased. */
  reporterPhone: string | null
  /** What they wrote, for the team that goes. null like the number. */
  callerWords: string | null
  lifeSafety?: DispatchLifeSafety
  place: ReportPlace
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined
}

const filled = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

export function buildResponderBrief(
  privateData: unknown,
  opsData: unknown,
  reportData?: unknown,
): ResponderBrief {
  const phone = phoneToCallSchema.safeParse(asRecord(privateData)?.contactPhone)
  const brief: ResponderBrief = {
    reporterPhone: phone.success ? phone.data : null,
    callerWords: filled(asRecord(reportData)?.description)?.slice(0, 1_000) ?? null,
    place: placeFromOps(opsData),
  }

  const lifeSafety = lifeSafetyFromOps(opsData)
  if (lifeSafety) brief.lifeSafety = lifeSafety

  return brief
}

/** Transaction read: call before the transaction's first write. */
export async function readResponderBrief(
  tx: Transaction,
  db: Firestore,
  reportId: string,
): Promise<ResponderBrief> {
  const [privateSnap, opsSnap, reportSnap] = await Promise.all([
    tx.get(db.collection('report_private').doc(reportId)),
    tx.get(db.collection('report_ops').doc(reportId)),
    tx.get(db.collection('reports').doc(reportId)),
  ])
  return buildResponderBrief(privateSnap.data(), opsSnap.data(), reportSnap.data())
}

/** Who is coming and how to call them. */
export interface SentPerson {
  uid: string
  name?: string
  phone?: string
}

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
 * Stores the reporter's number and words where only the assigned responder can read it
 * (dispatch_contacts in firestore.rules). Always written, even without a
 * number: a repeat dispatch to the same responder reuses the dispatch ID and
 * must not keep an old one.
 */
export function writeDispatchContact(
  tx: Transaction,
  db: Firestore,
  contact: { dispatchRef: DocumentReference; reportId: string; responderUid: string } & Pick<
    ResponderBrief,
    'reporterPhone' | 'callerWords'
  >,
): void {
  tx.set(db.collection('dispatch_contacts').doc(contact.dispatchRef.id), {
    reportId: contact.reportId,
    responderUid: contact.responderUid,
    phone: contact.reporterPhone,
    words: contact.callerWords,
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
 * The landmark goes for the same reason: "in front of Nena's house". So do the
 * same words in every incident this report was ever joined into.
 *
 * The responder's copy of the callback number and of the words goes, including the one that
 * dispatches held before dispatch_contacts existed. The life-safety copy keeps
 * only its yes/no flags; lifeSafety stays an object because deployed responder
 * apps parse it as one.
 */
export async function eraseReporterDetails(db: Firestore, reportId: string): Promise<void> {
  await eraseFromOps(db, reportId)
  await eraseFromHistory(db, reportId)
  const contacts = await db.collection('dispatch_contacts').where('reportId', '==', reportId).get()
  for (const contact of contacts.docs) await contact.ref.update({ phone: null, words: null })
  await eraseFromDispatches(db, reportId)
  await eraseFromRequests(db, reportId)
}

async function eraseFromOps(db: Firestore, reportId: string): Promise<void> {
  const opsRef = db.collection('report_ops').doc(reportId)
  const ops = (await opsRef.get()).data()
  await eraseFromJoined(db, reportId, ops)
  if (ops?.nearestLandmark) await opsRef.update({ nearestLandmark: '' })
  const ownPlace = asRecord(ops?.ownPlace)
  if (ownPlace) await opsRef.update({ ownPlace: { ...ownPlace, landmark: '' } })
  const triage = asRecord(ops?.triage)
  if (triage && SENSITIVE_TRIAGE_FIELDS.some((field) => field in triage)) {
    // Rewrite the map rather than FieldValue.delete(): same result, and it
    // runs unchanged against the rules-unit-testing client in tests.
    await opsRef.update({ triage: without(triage, SENSITIVE_TRIAGE_FIELDS) })
  }
}

/** The history repeats those words, and keeps the old ones to put back. */
async function eraseFromHistory(db: Firestore, reportId: string): Promise<void> {
  const events = await db.collection('report_events').where('reportId', '==', reportId).get()
  for (const event of events.docs) {
    const before = asRecord(event.data().before)
    if (before) await event.ref.update({ reason: null, before: { ...before, landmark: '' } })
  }
}

async function eraseFromDispatches(db: Firestore, reportId: string): Promise<void> {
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
}

async function eraseFromRequests(db: Firestore, reportId: string): Promise<void> {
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

/** The incidents a report was joined into carry what it said, also after it was taken out. */
async function eraseFromJoined(
  db: Firestore,
  reportId: string,
  ops: Record<string, unknown> | undefined,
): Promise<void> {
  const joins = await db
    .collection('report_events')
    .where('alsoAbout', 'array-contains', reportId)
    .get()
  const words = typeof ops?.nearestLandmark === 'string' ? ops.nearestLandmark.trim() : ''
  const clean = (text: unknown) =>
    typeof text === 'string' && words
      ? text.replaceAll(words, '').replace(/^[. ]+|[. ]+$/g, '')
      : (text ?? null)
  for (const keptId of new Set(joins.docs.map((event) => event.data().reportId as string))) {
    const keptRef = db.collection('report_ops').doc(keptId)
    const kept = (await keptRef.get()).data() ?? {}
    const cleaned = {
      nearestLandmark: clean(kept.nearestLandmark) ?? '',
      ...withoutWordsOf(reportId, kept.joined),
    }
    await keptRef.set(cleaned, { mergeFields: Object.keys(cleaned) })
    await cleanPlaceEvents(db, keptId, clean)
    await rewriteCopies(db, keptId, { ...kept, ...cleaned })
  }
}

function withoutWordsOf(reportId: string, joinedValue: unknown) {
  const joined = asRecord(joinedValue)
  const its = asRecord(joined?.[reportId])
  if (!its) return {}
  const place = { ...asRecord(its.place), landmark: '' }
  const triage = without(asRecord(its.triage) ?? {}, SENSITIVE_TRIAGE_FIELDS)
  return { joined: { ...joined, [reportId]: { ...its, place, triage } } }
}

async function cleanPlaceEvents(
  db: Firestore,
  reportId: string,
  clean: (text: unknown) => unknown,
): Promise<void> {
  const events = await db.collection('report_events').where('reportId', '==', reportId).get()
  for (const event of events.docs) {
    const { before, reason } = event.data()
    const place = asRecord(before)
    if (!place) continue
    await event.ref.update({
      reason: clean(reason),
      before: { ...place, landmark: clean(place.landmark) },
    })
  }
}

/** Teams and agencies keep what the other callers of the incident said. */
async function rewriteCopies(
  db: Firestore,
  reportId: string,
  ops: Record<string, unknown>,
): Promise<void> {
  const life = lifeSafetyFromOps(ops)
  const { landmark } = placeFromOps(ops)
  const copyOf = (incident: Record<string, unknown>) => ({
    ...without(incident, ['landmark']),
    ...(landmark && { landmark }),
  })
  const about = (name: string) => db.collection(name).where('reportId', '==', reportId).get()
  for (const { ref, data } of await about('dispatches').then(readAll)) {
    const incident = asRecord(data.incident)
    await ref.update({
      ...(incident && { incident: copyOf(incident) }),
      ...(life && { lifeSafety: life }),
    })
  }
  for (const { ref, data } of await about('agency_assistance_requests').then(readAll)) {
    const incident = asRecord(data.incident)
    if (!incident) continue
    await ref.update({ incident: { ...copyOf(incident), ...(life && { lifeSafety: life }) } })
  }
}

const readAll = (snap: QuerySnapshot) =>
  snap.docs.map((doc) => ({ ref: doc.ref, data: doc.data() }))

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
