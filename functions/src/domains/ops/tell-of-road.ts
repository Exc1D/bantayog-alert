import type { Firestore } from 'firebase-admin/firestore'
import { roadsNearWay, type ClosedRoadInput } from '@bantayog/shared-validators'
import { rtdb } from '../../admin-init.js'
import { sendFcmToResponder } from './fcm-send.js'

interface Point {
  lat: number
  lng: number
}
interface Team {
  uid: string
  reportId: string
  dispatchId: string
  to: Point
}

const NOT_THERE_YET = ['accepted', 'acknowledged', 'en_route']
/** An older one says where they were, not where they are. */
const PLACE_MAX_AGE_MS = 15 * 60_000

async function placeOf(uid: string, now: number): Promise<Point | null> {
  const value: unknown = (await rtdb.ref('responder_locations/' + uid).get()).val()
  const { lat, lng, capturedAt } = (value ?? {}) as Partial<Point & { capturedAt: number }>
  const isFresh = now - (capturedAt ?? 0) < PLACE_MAX_AGE_MS
  return lat !== undefined && lng !== undefined && isFresh ? { lat, lng } : null
}

async function teamsOnTheWay(db: Firestore): Promise<Team[]> {
  const { docs } = await db.collection('dispatches').where('status', 'in', NOT_THERE_YET).get()
  return docs.flatMap((doc) => {
    const { assignedTo, reportId, incident } = doc.data() as {
      assignedTo?: { uid?: string }
      reportId: string
      incident?: { location?: Point }
    }
    const to = incident?.location
    const uid = assignedTo?.uid
    return uid && to ? [{ uid, reportId, dispatchId: doc.id, to }] : []
  })
}

const WORDS = {
  closed: {
    en: (name: string) => [`${name} is closed`, 'It is near your way. Look for another road.'],
    fil: (name: string) => [`Sarado ang ${name}`, 'Malapit ito sa daan mo. Humanap ng ibang daan.'],
  },
  trucks: {
    en: (name: string) => [`${name}: only trucks get through`, 'It is near your way.'],
    fil: (name: string) => [`${name}: trak lang ang nakakalusot`, 'Malapit ito sa daan mo.'],
  },
}

/**
 * They drive with the map app open, which does not know this road, so only a push
 * reaches them. Best effort: the road is on their map already, also when this fails.
 */
export async function tellTeamsOfRoad(
  db: Firestore,
  road: ClosedRoadInput,
  now: number,
): Promise<void> {
  try {
    const teams = await teamsOnTheWay(db)
    await Promise.all(
      teams.map(async ({ uid, reportId, dispatchId, to }) => {
        const from = (await placeOf(uid, now)) ?? to
        if (roadsNearWay([road], from, to).length === 0) return
        const [title = '', body = ''] = WORDS[road.state].en(road.name)
        const [filTitle = '', filBody = ''] = WORDS[road.state].fil(road.name)
        await sendFcmToResponder({
          ...{ uid, title, body, fil: { title: filTitle, body: filBody } },
          data: { kind: 'news', dispatchId, reportId, road: road.name },
        })
      }),
    )
  } catch (err: unknown) {
    console.error('[roads] could not tell the teams on the way', err)
  }
}
