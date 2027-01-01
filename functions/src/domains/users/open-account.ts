import type { Firestore, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { adminAuth } from '../../admin-init.js'
import type { AdminActor } from '../shared/admin-callable.js'
import {
  buildActiveAccountDoc,
  buildClaimRevocationDoc,
  buildStaffClaims,
} from './custom-claims.js'

/** What is asked about everybody who gets an account from an office. */
export const personFields = {
  displayName: z.string().trim().min(1).max(128),
  // They sign in with it, and set their own password from a link sent to it.
  email: z.email().max(254).toLowerCase(),
  phone: z.string().regex(/^\+[1-9]\d{1,14}$/, 'phone must be E.164 format'),
}

const codeOf = (err: unknown) => (err as { code?: unknown } | null)?.code

/** Firebase's own refusals of an email, in words that the admin app knows. */
export function emailRefusal(err: unknown): unknown {
  if (codeOf(err) === 'auth/email-already-exists') {
    return new BantayogError(BantayogErrorCode.CONFLICT, 'This email already has an account', {
      cause: err,
    })
  }
  if (codeOf(err) === 'auth/invalid-email') {
    return new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'invalid email', { cause: err })
  }
  return err
}

export async function requireAgency(db: Firestore, agencyId: string): Promise<void> {
  if (!(await db.collection('agencies').doc(agencyId).get()).exists) {
    throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Agency not found')
  }
}

export function writeAccountAudit(
  tx: Transaction,
  db: Firestore,
  event: { actor: AdminActor; targetUid: string; targetRole: string; action: string; at: number },
): void {
  const ref = db.collection('audit_events').doc()
  tx.set(ref, {
    ...event,
    eventId: ref.id,
    eventType: 'user_management',
    actor: event.actor.uid,
    actorRole: event.actor.claims.role ?? 'unknown',
    correlationId: crypto.randomUUID(),
    schemaVersion: 1,
  })
}

interface NewAccount {
  displayName: string
  email: string
  phone: string
  role: 'responder' | 'municipal_admin' | 'agency_admin' | 'provincial_superadmin'
  agencyId?: string | undefined
  municipalityId?: string | undefined
  actor: AdminActor
  at: number
  /** What this kind of account needs besides what all of them have. */
  writeMore?: (tx: Transaction, uid: string) => void
}

/**
 * Makes the sign-in and everything that goes with it, or nothing. It has no
 * password: nobody can use it until the person has opened the link in their
 * email. The phone number stays off the sign-in, because the same person may use
 * it for the citizen app, and Firebase allows a number only once.
 */
export async function openAccount(db: Firestore, person: NewAccount): Promise<string> {
  const { displayName, email, phone, role, agencyId, municipalityId, at } = person
  const { uid } = await adminAuth.createUser({ displayName, email }).catch((err: unknown) => {
    throw emailRefusal(err)
  })
  try {
    const claims = buildStaffClaims({
      ...{ uid, role, municipalityId, agencyId, mfaEnrolled: false },
      permittedMunicipalityIds: municipalityId ? [municipalityId] : [],
    })
    await adminAuth.setCustomUserClaims(uid, claims)
    // eslint-disable-next-line @typescript-eslint/require-await
    await db.runTransaction(async (tx) => {
      tx.set(db.collection('users').doc(uid), {
        ...{ uid, role, displayName, email, phone },
        municipalityId: municipalityId ?? null,
        agencyId: agencyId ?? null,
        status: 'active',
        createdAt: at,
        updatedAt: at,
      })
      tx.set(db.collection('active_accounts').doc(uid), buildActiveAccountDoc(uid, claims, at))
      tx.set(
        db.collection('claim_revocations').doc(uid),
        buildClaimRevocationDoc(uid, at, 'claims_updated'),
      )
      person.writeMore?.(tx, uid)
      writeAccountAudit(tx, db, {
        ...{ actor: person.actor, targetUid: uid, targetRole: role, action: 'created', at },
      })
    })
  } catch (err: unknown) {
    await adminAuth.deleteUser(uid).catch((deleteErr: unknown) => {
      console.error('[openAccount] could not take the sign-in back:', uid, deleteErr)
    })
    throw err
  }
  return uid
}
