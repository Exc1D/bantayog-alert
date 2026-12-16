import type { Firestore, Transaction } from 'firebase-admin/firestore'
import { msisdnPhSchema, type DispatchLifeSafety } from '@bantayog/shared-validators'

/**
 * What the assigned responder needs from the report but cannot read:
 * report_private and report_ops are admin-only by rules. Copied onto the
 * dispatch at dispatch time. The erasure and retention sweeps delete
 * reporterContactPhone from dispatches when they null report_private.
 */
export interface ResponderBrief {
  reporterContactPhone?: string
  lifeSafety?: DispatchLifeSafety
}

const MAX_URGENCY_REASON = 500

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined
}

export function buildResponderBrief(privateData: unknown, opsData: unknown): ResponderBrief {
  const brief: ResponderBrief = {}

  const phone = asRecord(privateData)?.contactPhone
  if (msisdnPhSchema.safeParse(phone).success) {
    brief.reporterContactPhone = phone as string
  }

  const triage = asRecord(asRecord(opsData)?.triage)
  if (
    triage &&
    typeof triage.peopleTrapped === 'boolean' &&
    typeof triage.peopleInjured === 'boolean'
  ) {
    const urgencyReason =
      typeof triage.urgencyReason === 'string'
        ? triage.urgencyReason.trim().slice(0, MAX_URGENCY_REASON)
        : ''
    if (triage.peopleTrapped || triage.peopleInjured || urgencyReason) {
      brief.lifeSafety = {
        trapped: triage.peopleTrapped,
        injured: triage.peopleInjured,
        ...(urgencyReason ? { urgencyReason } : {}),
      }
    }
  }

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

/**
 * Erasure and retention: null the copied callback number on every dispatch
 * for this report. Call it wherever report_private.contactPhone is nulled.
 */
export async function eraseReporterContactOnDispatches(
  db: Firestore,
  reportId: string,
): Promise<void> {
  const dispatches = await db.collection('dispatches').where('reportId', '==', reportId).get()
  for (const dispatch of dispatches.docs) {
    if (dispatch.data().reporterContactPhone != null) {
      await dispatch.ref.update({ reporterContactPhone: null })
    }
  }
}
