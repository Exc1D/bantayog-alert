import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { z } from 'zod'
import {
  CAMARINES_NORTE_MUNICIPALITIES,
  updateMunicipalityContactInputSchema,
} from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { requireActiveAccount } from '../shared/active-account.js'
import { PROVINCIAL_SUPERADMIN } from '../../constants/roles.js'
import { requireAuth } from '../shared/https-error.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getAdminCallableCorsOrigins } from '../shared/callable-config.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { streamAuditEvent } from './audit-stream.js'

export interface UpdateMunicipalityContactDeps {
  municipalityId: string
  mdrrmoLabel: string
  mdrrmoHotline: string
  /** What the editor saw when they began. An edit of anything older is refused. */
  seen?: { mdrrmoLabel: string; mdrrmoHotline: string } | undefined
  actor: {
    uid: string
    claims: {
      role?: string
      municipalityId?: string
    }
  }
  now: number
}

/**
 * Provincial superadmins edit any municipality's MDRRMO contact card; a
 * municipal admin may only edit their own jurisdiction. Citizens see these
 * fields live on the post-submission RevealSheet and SMS/hotline fallbacks.
 */
function assertActorCanEditContact(deps: UpdateMunicipalityContactDeps): void {
  const { role, municipalityId } = deps.actor.claims
  if (role === PROVINCIAL_SUPERADMIN) return
  if (role !== 'municipal_admin') {
    throw new HttpsError('permission-denied', 'municipal_admin or provincial_superadmin required')
  }
  if (!municipalityId) {
    throw new HttpsError('permission-denied', 'municipality scope required')
  }
  if (municipalityId !== deps.municipalityId) {
    throw new HttpsError('permission-denied', 'municipality not in your jurisdiction')
  }
}

export async function updateMunicipalityContactCore(
  db: Firestore,
  deps: UpdateMunicipalityContactDeps,
): Promise<{
  municipalityId: string
  mdrrmoLabel: string
  mdrrmoHotline: string
  updatedAt: number
}> {
  assertActorCanEditContact(deps)

  const ref = db.collection('municipalities').doc(deps.municipalityId)
  // Two offices may edit one hotline at once, and citizens in danger call the result.
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const contact = {
      mdrrmoLabel: deps.mdrrmoLabel,
      mdrrmoHotline: deps.mdrrmoHotline,
      contactUpdatedAt: deps.now,
      contactUpdatedBy: deps.actor.uid,
    }
    const { seen } = deps
    const stored = snap.data() ?? {}
    const holds = (value: { mdrrmoLabel: string; mdrrmoHotline: string }) =>
      (stored.mdrrmoLabel ?? '') === value.mdrrmoLabel &&
      (stored.mdrrmoHotline ?? '') === value.mdrrmoHotline
    // A second try after a lost answer finds its own values, which is fine.
    if (seen && !holds(seen) && !holds(deps)) {
      throw new HttpsError('failed-precondition', 'the hotline was changed in the meantime')
    }
    if (snap.exists) {
      tx.update(ref, contact)
      return
    }
    const municipality = CAMARINES_NORTE_MUNICIPALITIES.find((m) => m.id === deps.municipalityId)
    if (!municipality) {
      throw new HttpsError('not-found', 'municipality not found')
    }
    tx.set(ref, { ...municipality, schemaVersion: 1, ...contact })
  })

  void streamAuditEvent({
    eventType: 'municipality_contact_updated',
    actorUid: deps.actor.uid,
    targetCollection: 'municipalities',
    targetDocumentId: deps.municipalityId,
    metadata: {
      mdrrmoLabel: deps.mdrrmoLabel,
      mdrrmoHotline: deps.mdrrmoHotline,
      ...(deps.actor.claims.role ? { actorRole: deps.actor.claims.role } : {}),
    },
    occurredAt: deps.now,
  })

  return {
    municipalityId: deps.municipalityId,
    mdrrmoLabel: deps.mdrrmoLabel,
    mdrrmoHotline: deps.mdrrmoHotline,
    updatedAt: deps.now,
  }
}

export const updateMunicipalityContact = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    cors: getAdminCallableCorsOrigins(),
  },
  async (request: CallableRequest<unknown>) => {
    const { uid, claims } = requireAuth(request, [PROVINCIAL_SUPERADMIN, 'municipal_admin'])

    await requireActiveAccount(adminDb, uid)
    const parsed = updateMunicipalityContactInputSchema.safeParse(request.data)
    if (!parsed.success) {
      console.error('updateMunicipalityContact validation failed:', z.treeifyError(parsed.error))
      throw new HttpsError('invalid-argument', 'malformed payload')
    }

    await enforceRateLimit(getFirestore(), {
      key: `updateMunicipalityContact:${uid}`,
      limit: 10,
      windowSeconds: 60,
      now: Timestamp.now(),
    })

    const actorClaims: UpdateMunicipalityContactDeps['actor']['claims'] = {
      ...(typeof claims.role === 'string' ? { role: claims.role } : {}),
      ...(typeof claims.municipalityId === 'string'
        ? { municipalityId: claims.municipalityId }
        : {}),
    }

    return updateMunicipalityContactCore(adminDb, {
      municipalityId: parsed.data.municipalityId,
      mdrrmoLabel: parsed.data.mdrrmoLabel,
      mdrrmoHotline: parsed.data.mdrrmoHotline,
      seen: parsed.data.seen,
      actor: { uid, claims: actorClaims },
      now: Date.now(),
    })
  },
)
