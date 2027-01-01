import ngeohash from 'ngeohash'
import {
  FieldValue,
  type DocumentData,
  type Firestore,
  type QueryDocumentSnapshot,
  type Transaction,
} from 'firebase-admin/firestore'
import {
  lifeSafetyFromOps,
  placeFromOps,
  teamNewsSchema,
  type DispatchLifeSafety,
  type TeamNews,
} from '@bantayog/shared-validators'
import { URGENT_LIFETIME_MS } from '../dispatches/agency-help.js'
import { dispatchIncident } from '../dispatches/dispatch-incident.js'
import { answerDeadlineMs, isActiveTeamStatus } from '../dispatches/dispatch-scope.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { placeOf, type Known } from './joined-reports.js'

/**
 * Teams and agencies cannot read a report, so each has a copy of what it says.
 * Whatever changes the facts or the place of an incident goes through here:
 * every copy is written again, and whoever is already going is told.
 */

type Doc = QueryDocumentSnapshot

export interface Copies {
  dispatches: Doc[]
  requests: Doc[]
}

/** Transaction read: call before the transaction's first write. */
export async function readCopies(
  tx: Transaction,
  db: Firestore,
  reportId: string,
): Promise<Copies> {
  const about = (collection: string) =>
    tx.get(db.collection(collection).where('reportId', '==', reportId))
  const [dispatches, requests] = await Promise.all([
    about('dispatches'),
    about('agency_assistance_requests'),
  ])
  return { dispatches: dispatches.docs, requests: requests.docs }
}

const peopleIn = ({ ops }: Known) => {
  const life = lifeSafetyFromOps(ops)
  return {
    trapped: life?.trapped === true,
    hurt: life?.injured === true,
    // Where the caller is does not change what a team has to do.
    all: JSON.stringify({ ...life, reporterOnScene: undefined }),
  }
}

function newsOfPeople(before: Known, after: Known) {
  const [was, is] = [peopleIn(before), peopleIn(after)]
  const trapped = is.trapped && !was.trapped
  const hurt = is.hurt && !was.hurt
  const takenOut = (was.trapped && !is.trapped) || (was.hurt && !is.hurt)
  const people = !trapped && !hurt && !takenOut && was.all !== is.all
  return { trapped, hurt, taken_out: takenOut, people }
}

function newsOfPlace(before: Known, after: Known) {
  const [from, to] = [placeOf(before), placeOf(after)]
  const moved = JSON.stringify(from.location) !== JSON.stringify(to.location)
  const described = from.landmark !== to.landmark || (from.doubt && !to.doubt)
  return { place: moved, unsure: to.doubt && !from.doubt, landmark: !moved && described }
}

function newsBetween(before: Known, after: Known, isCorrected: boolean): TeamNews[] {
  const people = newsOfPeople(before, after)
  const news: Record<TeamNews, boolean> = {
    ...people,
    // No other caller was wrong about the place. The office knows more about the same people.
    ...(isCorrected && { taken_out: false, people: people.people || people.taken_out }),
    ...newsOfPlace(before, after),
  }
  return teamNewsSchema.options.filter((one) => news[one])
}

/** The history then keeps the place as it was, to put it back. */
export const isAboutPlace = (news: TeamNews[]) =>
  news.some((one) => one === 'place' || one === 'unsure' || one === 'landmark')

/** News nobody has told them yet stays, unless it is no longer true. */
function untold(
  dispatch: DocumentData,
  news: TeamNews[],
  life: DispatchLifeSafety | undefined,
  doubt: boolean,
) {
  const { what: earlier = [] } = (dispatch.tell ?? {}) as { what?: TeamNews[] }
  const isStillTrue: Partial<Record<TeamNews, boolean>> = {
    trapped: life?.trapped === true,
    hurt: life?.injured === true,
    unsure: doubt,
  }
  return teamNewsSchema.options.filter(
    (one) => (earlier.includes(one) || news.includes(one)) && isStillTrue[one] !== false,
  )
}

export interface TeamsToTell {
  news: TeamNews[]
  landmark: string
  teams: { dispatchId: string; reportId: string; uid: string }[]
}

export function writeCopies(
  tx: Transaction,
  { dispatches, requests }: Copies,
  {
    before,
    after,
    at,
    isCorrected = false,
  }: { before: Known; after: Known; at: number; isCorrected?: boolean },
): TeamsToTell {
  const news = newsBetween(before, after, isCorrected)
  const place = placeFromOps(after.ops)
  const lifeSafety = lifeSafetyFromOps(after.ops)
  const incident = dispatchIncident(after.report, place)
  const atRisk = lifeSafety?.trapped === true || lifeSafety?.injured === true
  const going = dispatches.filter((doc) => isActiveTeamStatus(doc.data().status))

  for (const doc of dispatches) {
    const dispatch = doc.data()
    const answerBy = Number(dispatch.acknowledgementDeadlineAt)
    tx.update(doc.ref, {
      incident,
      lifeSafety: lifeSafety ?? FieldValue.delete(),
      ...(going.includes(doc) &&
        news.length > 0 && {
          tell: { at, what: untold(dispatch, news, lifeSafety, placeOf(after).doubt) },
        }),
      // Nobody waits long for an answer once lives are at risk.
      ...(dispatch.status === 'pending' &&
        atRisk && {
          acknowledgementDeadlineAt: Math.min(answerBy, at + answerDeadlineMs({}, lifeSafety)),
        }),
    })
  }
  for (const doc of requests) {
    const request = doc.data()
    const { landmark: _, lifeSafety: __, ...copy } = (request.incident ?? {}) as DocumentData
    tx.update(doc.ref, {
      incident: {
        ...copy,
        reportType: incident.reportType,
        severity: incident.severity,
        barangayId: incident.barangayId,
        ...place,
        ...(incident.location && { location: incident.location }),
        ...(lifeSafety && { lifeSafety }),
      },
      ...(request.status === 'pending' &&
        atRisk && {
          priority: 'urgent',
          expiresAt: Math.min(Number(request.expiresAt), at + URGENT_LIFETIME_MS),
        }),
    })
  }
  return {
    news,
    landmark: place.landmark ?? '',
    teams: going.map((doc) => {
      const { reportId, assignedTo } = doc.data() as {
        reportId: string
        assignedTo: { uid: string }
      }
      return { dispatchId: doc.id, reportId, uid: assignedTo.uid }
    }),
  }
}

const TITLES: Record<TeamNews, string> = {
  trapped: 'People are trapped now',
  hurt: 'People are hurt now',
  taken_out: 'A report of people in danger was taken out',
  people: 'News about the people there',
  place: 'The place has changed',
  unsure: 'The place is not certain any more',
  landmark: 'More about the place',
}

const TITLES_IN_FILIPINO: Record<TeamNews, string> = {
  trapped: 'May mga na-trap na',
  hurt: 'May mga nasaktan na',
  taken_out: 'Tinanggal ang ulat na may nanganganib',
  people: 'May balita tungkol sa mga tao roon',
  place: 'Nagbago ang lugar',
  unsure: 'Hindi na sigurado ang lugar',
  landmark: 'May dagdag na detalye sa lugar',
}

/** After the transaction. The office is asked to call them as well. */
export async function pushNews({ news, landmark, teams }: TeamsToTell): Promise<void> {
  const [worst] = news
  if (!worst) return
  const body = `${landmark ? `Near: ${landmark}. ` : ''}Open the app to see what is known.`
  const fil = {
    title: TITLES_IN_FILIPINO[worst],
    body: `${landmark ? `Malapit sa: ${landmark}. ` : ''}Buksan ang app para makita ang nalalaman.`,
  }
  await Promise.all(
    teams.map(({ dispatchId, reportId, uid }) =>
      sendFcmToResponder({
        uid,
        title: TITLES[worst],
        body,
        fil,
        data: { kind: 'news', dispatchId, reportId },
      }),
    ),
  )
}

/** What withJoined, or a person, may have changed on the report itself. */
export function writeKnown(
  tx: Transaction,
  db: Firestore,
  reportId: string,
  { report, ops }: Known,
  { at, more = {}, moreOps = {} }: { at: number; more?: DocumentData; moreOps?: DocumentData },
): void {
  const { location, landmark, doubt, barangayId } = placeOf({ report, ops })
  const orNone = (value: unknown) => value ?? FieldValue.delete()
  tx.update(db.collection('reports').doc(reportId), {
    ...(report.severity !== undefined && { severity: report.severity }),
    publicLocation: orNone(location),
    ...(barangayId && { barangayId }),
    // The admin app reads report_ops once per incident. This tells it to look again.
    opsChangedAt: at,
    ...more,
  })
  const fields = {
    ...(ops.severity !== undefined && { severity: ops.severity }),
    nearestLandmark: landmark,
    requiresLocationFollowUp: doubt,
    ...(location && { locationGeohash: ngeohash.encode(location.lat, location.lng, 6) }),
    placeDisputed: orNone(ops.placeDisputed),
    placeFrom: orNone(ops.placeFrom),
    joined: orNone(ops.joined),
    ownPlace: orNone(ops.ownPlace),
    updatedAt: at,
    ...moreOps,
  }
  // Whole fields, never merged into: a report that was taken out must be gone.
  tx.set(db.collection('report_ops').doc(reportId), fields, { mergeFields: Object.keys(fields) })
}
