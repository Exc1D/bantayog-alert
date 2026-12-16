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

export async function duplicateClusterTriggerCore(
  db: FirebaseFirestore.Firestore,
  snap: QueryDocumentSnapshot,
): Promise<void> {
  const data = snap.data()
  const {
    locationGeohash,
    municipalityId,
    reportType,
    createdAt,
    duplicateClusterId: existingCluster,
  } = data

  if (typeof locationGeohash !== 'string' || locationGeohash.length < 6) return
  if (isPinAtReporter(data)) return
  if (typeof municipalityId !== 'string' || municipalityId.length === 0) return
  if (typeof reportType !== 'string' || reportType.length === 0) return

  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return
  const nowMs = createdAt
  const cutoff = nowMs - TWO_H_MS

  const candidates = await db
    .collection('report_ops')
    .where('municipalityId', '==', municipalityId)
    .where('reportType', '==', reportType)
    .where('status', 'in', NON_TERMINAL_STATUSES)
    .where('createdAt', '>', cutoff)
    .orderBy('createdAt', 'desc')
    .limit(300)
    .get()

  const prefix = locationGeohash.slice(0, 6)
  const neighborPrefixes = new Set([prefix, ...ngeohash.neighbors(prefix)])
  let triggerPoint: { latitude: number; longitude: number }
  try {
    triggerPoint = ngeohash.decode(locationGeohash)
  } catch {
    return
  }
  const triggerCoord = point([triggerPoint.longitude, triggerPoint.latitude])

  const nearby = candidates.docs.filter((d) => {
    if (d.id === snap.id) return false
    if (isPinAtReporter(d.data())) return false
    const gh = d.data().locationGeohash
    if (typeof gh !== 'string' || gh.length < 6) return false
    if (!neighborPrefixes.has(gh.slice(0, 6))) return false
    try {
      const pt = ngeohash.decode(gh)
      const dist = distance(point([pt.longitude, pt.latitude]), triggerCoord, {
        units: 'meters',
      })
      return dist <= PROXIMITY_METERS
    } catch {
      return false
    }
  })

  if (nearby.length === 0) return

  const normalizeClusterId = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : undefined
  }

  const normalizedExistingCluster = normalizeClusterId(existingCluster)

  const existingClusterFromNearby = nearby
    .map((d): unknown => d.data().duplicateClusterId)
    .map(normalizeClusterId)
    .find((value): value is string => value !== undefined)

  const clusterId = normalizedExistingCluster ?? existingClusterFromNearby ?? crypto.randomUUID()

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
