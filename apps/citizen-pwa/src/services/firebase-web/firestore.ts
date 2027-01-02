import {
  collection,
  getFirestore,
  query,
  where,
  orderBy,
  limit,
  type Firestore,
} from 'firebase/firestore'
import type { FirebaseApp } from 'firebase/app'
import type { AlertDoc } from '@bantayog/shared-types'
import { warningDanger, warningDetails, type WarningDetails } from '@bantayog/shared-validators'
import { onConfirmedSnapshot } from '../confirmed-snapshot.js'

function stringField(data: Record<string, unknown>, key: string): string | undefined {
  const value = data[key]
  return typeof value === 'string' && value.trim() ? value : undefined
}

function numberField(data: Record<string, unknown>, key: string): number | undefined {
  const value = data[key]
  return typeof value === 'number' ? value : undefined
}

function stringListField(data: Record<string, unknown>, key: string): string[] | undefined {
  const value = data[key]
  if (!Array.isArray(value)) return undefined
  const items = value.filter((item): item is string => typeof item === 'string')
  return items.length > 0 ? items : undefined
}

function severityField(data: Record<string, unknown>, hazardType: string): AlertDoc['severity'] {
  const severity = stringField(data, 'severity')
  if (
    severity === 'info' ||
    severity === 'low' ||
    severity === 'medium' ||
    severity === 'high' ||
    severity === 'critical'
  ) {
    return severity
  }
  return warningDanger(hazardType)
}

/** As read, before its words are put in somebody's language. */
export type ReadAlert = AlertDoc & { details: WarningDetails }

// fallow-ignore-next-line complexity
function mapAlertDoc(id: string, data: Record<string, unknown>): ReadAlert {
  const hazardType = stringField(data, 'hazardType') ?? 'other'
  const municipalityIds = stringListField(data, 'affectedMunicipalityIds')
  const details = warningDetails(data)
  const { endsAt, changedAt } = details
  const isOver = numberField(data, 'endedAt') !== undefined
  return {
    id: stringField(data, 'id') ?? stringField(data, 'alertId') ?? id,
    title: stringField(data, 'title') ?? '',
    body: stringField(data, 'body') ?? stringField(data, 'message') ?? '',
    severity: severityField(data, hazardType),
    publishedAt: numberField(data, 'publishedAt') ?? numberField(data, 'declaredAt') ?? 0,
    publishedBy: stringField(data, 'publishedBy') ?? stringField(data, 'declaredBy') ?? '',
    kind: hazardType,
    details,
    ...(changedAt === undefined ? {} : { changedAt }),
    ...(municipalityIds ? { municipalityIds } : {}),
    ...(endsAt === undefined ? {} : { endsAt }),
    ...(isOver ? { overNote: stringField(data, 'endMessage') ?? '' } : {}),
  }
}

export function getFirebaseDb(app: FirebaseApp): Firestore {
  return getFirestore(app)
}

const ALERTS_LOOK_BACK_MS = 30 * 86_400_000

export function subscribeAlerts(
  db: Firestore,
  callback: (value: ReadAlert[]) => void,
  onError?: (error: Error) => void,
): () => void {
  return onConfirmedSnapshot(
    query(
      collection(db, 'alerts'),
      where('visibility', '==', 'public'),
      // Twelve towns send them. By count alone, an order that still holds falls off the list.
      where('publishedAt', '>=', Date.now() - ALERTS_LOOK_BACK_MS),
      orderBy('publishedAt', 'desc'),
      limit(200),
    ),
    (snapshot) => {
      callback(snapshot.docs.map((item) => mapAlertDoc(item.id, item.data())))
    },
    (error) => {
      console.error('subscribeAlerts error:', error)
      if (onError) {
        onError(error)
      } else {
        callback([])
      }
    },
  )
}
