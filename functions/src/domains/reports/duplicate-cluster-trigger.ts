import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import * as ngeohash from 'ngeohash'
import { point } from '@turf/helpers'
import { distance } from '@turf/distance'
import type { QueryDocumentSnapshot } from 'firebase-admin/firestore'
import { adminDb } from '../../admin-init.js'
import { logDimension } from '@bantayog/shared-validators'

const log = logDimension('duplicateClusterTrigger')

const NON_TERMINAL_STATUSES = [
  'new',
  'awaiting_verify',
  'verified',
  'assigned',
  'acknowledged',
  'en_route',
  'on_scene',
  'reopened',
]
const TWO_H_MS = 2 * 60 * 60 * 1000
const PROXIMITY_METERS = 200
const BATCH_CAP = 250

// Filed for someone elsewhere and not yet confirmed by an admin: the pin is the
// reporter's GPS, not where the people are, so proximity means nothing yet.
function isPinAtReporter(data: FirebaseFirestore.DocumentData): boolean {
  const triage: unknown = data.triage
  return (
    data.requiresLocationFollowUp === true &&
    typeof triage === 'object' &&
    triage !== null &&
    (triage as { reporterOnScene?: unknown }).reporterOnScene === false
  )
}

// Within PROXIMITY_METERS of the new report, by a cheap geohash-cell check first.
function isNearby(
  data: FirebaseFirestore.DocumentData,
  neighborPrefixes: ReadonlySet<string>,
  triggerCoord: ReturnType<typeof point>,
): boolean {
  if (isPinAtReporter(data)) return false
  const gh: unknown = data.locationGeohash
  if (typeof gh !== 'string' || gh.length < 6) return false
  if (!neighborPrefixes.has(gh.slice(0, 6))) return false
  try {
    const pt = ngeohash.decode(gh)
    const dist = distance(point([pt.longitude, pt.latitude]), triggerCoord, { units: 'meters' })
    return dist <= PROXIMITY_METERS
  } catch {
    return false
  }
}

interface ClusterTrigger {
  locationGeohash: string
  municipalityId: string
  reportType: string
  createdAt: number
}

// The fields clustering needs, or undefined when this report cannot be clustered.
function readClusterTrigger(data: FirebaseFirestore.DocumentData): ClusterTrigger | undefined {
  const { locationGeohash, municipalityId, reportType, createdAt } = data
  if (!isText(locationGeohash, 6) || !isText(municipalityId, 1) || !isText(reportType, 1)) {
    return undefined
  }
  if (isPinAtReporter(data)) return undefined
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return undefined
  return { locationGeohash, municipalityId, reportType, createdAt }
}

function isText(value: unknown, minLength: number): value is string {
  return typeof value === 'string' && value.length >= minLength
}

function findNearbyDocs(
  docs: readonly QueryDocumentSnapshot[],
  triggerId: string,
  locationGeohash: string,
): QueryDocumentSnapshot[] {
  const prefix = locationGeohash.slice(0, 6)
  const neighborPrefixes = new Set([prefix, ...ngeohash.neighbors(prefix)])
  let triggerPoint: { latitude: number; longitude: number }
  try {
    triggerPoint = ngeohash.decode(locationGeohash)
  } catch {
    return []
  }
  const triggerCoord = point([triggerPoint.longitude, triggerPoint.latitude])
  return docs.filter(
    (d) => d.id !== triggerId && isNearby(d.data(), neighborPrefixes, triggerCoord),
  )
}

function normalizeClusterId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

// Join the trigger's own cluster first, else a nearby report's, else start one.
function chooseClusterId(
  existingCluster: unknown,
  nearby: readonly QueryDocumentSnapshot[],
): string {
  const existingClusterFromNearby = nearby
    .map((d): unknown => d.data().duplicateClusterId)
    .map(normalizeClusterId)
    .find((value): value is string => value !== undefined)
  return normalizeClusterId(existingCluster) ?? existingClusterFromNearby ?? crypto.randomUUID()
}

export async function duplicateClusterTriggerCore(
  db: FirebaseFirestore.Firestore,
  snap: QueryDocumentSnapshot,
): Promise<void> {
  const data = snap.data()
  const existingCluster: unknown = data.duplicateClusterId
  const trigger = readClusterTrigger(data)
  if (!trigger) return
  const { locationGeohash, municipalityId, reportType, createdAt } = trigger
  const cutoff = createdAt - TWO_H_MS

  const candidates = await db
    .collection('report_ops')
    .where('municipalityId', '==', municipalityId)
    .where('reportType', '==', reportType)
    .where('status', 'in', NON_TERMINAL_STATUSES)
    .where('createdAt', '>', cutoff)
    .orderBy('createdAt', 'desc')
    .limit(300)
    .get()

  const nearby = findNearbyDocs(candidates.docs, snap.id, locationGeohash)
  if (nearby.length === 0) return

  const clusterId = chooseClusterId(existingCluster, nearby)

  const needsUpdate = nearby.filter((d) => d.data().duplicateClusterId !== clusterId)
  const maxNearbyUpdates = existingCluster !== clusterId ? BATCH_CAP - 1 : BATCH_CAP
  const toUpdate = needsUpdate.slice(0, maxNearbyUpdates)

  if (needsUpdate.length > maxNearbyUpdates) {
    log({
      severity: 'WARNING',
      code: 'dup.cluster.truncated',
      message: `Truncated duplicate cluster from ${String(needsUpdate.length)} to ${String(maxNearbyUpdates)} docs`,
      data: { reportId: snap.id, nearbyCount: needsUpdate.length, batchCap: maxNearbyUpdates },
    })
  }

  if (toUpdate.length === 0 && existingCluster === clusterId) return

  const batch = db.batch()
  if (existingCluster !== clusterId) {
    batch.update(snap.ref, { duplicateClusterId: clusterId })
  }
  for (const d of toUpdate) {
    batch.update(d.ref, { duplicateClusterId: clusterId })
  }
  await batch.commit()

  const assignedCount = toUpdate.length + (existingCluster !== clusterId ? 1 : 0)
  log({
    severity: 'INFO',
    code: 'dup.cluster.assigned',
    message: `Assigned ${String(assignedCount)} docs to cluster ${clusterId}`,
  })
}

export const duplicateClusterTrigger = onDocumentCreated(
  { document: 'report_ops/{reportId}', region: 'asia-southeast1' },
  async (event) => {
    const snap = event.data
    if (!snap) return
    try {
      await duplicateClusterTriggerCore(adminDb, snap)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      log({
        severity: 'ERROR',
        code: 'dup.cluster.trigger_failed',
        message: `Duplicate cluster trigger failed for ${event.params.reportId}: ${message}`,
        data: { reportId: event.params.reportId, error: message },
      })
      throw err
    }
  },
)
