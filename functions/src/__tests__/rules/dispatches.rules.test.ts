import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  where,
  updateDoc,
} from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authed, createTestEnvSafe } from '../helpers/rules-harness.js'
import { seedActiveAccount, seedDispatchRT, staffClaims, ts } from '../helpers/seed-factories.js'

let env: RulesTestEnvironment | undefined

const itif = (condition: boolean) =>
  condition ||
  process.env.FIRESTORE_EMULATOR_HOST ||
  process.env.FIREBASE_DATABASE_EMULATOR_HOST ||
  process.env.FIREBASE_STORAGE_EMULATOR_HOST
    ? it
    : it.skip

beforeAll(async () => {
  env = await createTestEnvSafe('demo-phase-2-dispatches')
  if (!env) return
  await seedActiveAccount(env, {
    uid: 'daet-admin',
    role: 'municipal_admin',
    municipalityId: 'daet',
  })
  await seedActiveAccount(env, {
    uid: 'resp-1',
    role: 'responder',
    municipalityId: 'daet',
    agencyId: 'bfp',
  })
  await seedActiveAccount(env, {
    uid: 'bfp-admin',
    role: 'agency_admin',
    municipalityId: 'daet',
    agencyId: 'bfp',
  })
  await seedDispatchRT(env, 'dispatch-1', {
    municipalityId: 'daet',
    status: 'accepted',
    dispatchedAt: ts,
    assignedTo: { uid: 'resp-1', agencyId: 'bfp', municipalityId: 'daet' },
  })
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'dispatch_contacts/dispatch-1'), {
      reportId: 'report-1',
      responderUid: 'resp-1',
      phone: '+639171234567',
    })
  })
  await seedDispatchRT(env, 'dispatch-2', {
    municipalityId: 'mercedes',
    status: 'accepted',
    dispatchedAt: ts,
    assignedTo: { uid: 'resp-2', agencyId: 'pcg', municipalityId: 'mercedes' },
  })
})

afterAll(async () => {
  await env?.cleanup()
})

describe('dispatches rules', () => {
  itif(!!env)('municipality admin reads their own dispatches', async () => {
    const db = authed(
      env,
      'daet-admin',
      staffClaims({ role: 'municipal_admin', municipalityId: 'daet' }),
    )
    await assertSucceeds(getDoc(doc(db, 'dispatches/dispatch-1')))
  })

  itif(!!env)('municipality admin can query their own dispatches list', async () => {
    const db = authed(
      env,
      'daet-admin',
      staffClaims({ role: 'municipal_admin', municipalityId: 'daet' }),
    )
    await assertSucceeds(
      getDocs(query(collection(db, 'dispatches'), where('municipalityId', '==', 'daet'))),
    )
  })

  // The same query the admin dispatch screen runs for an agency admin.
  function agencyDispatchList(agencyId: string) {
    const db = authed(
      env,
      'bfp-admin',
      staffClaims({ role: 'agency_admin', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    return query(
      collection(db, 'dispatches'),
      where('assignedTo.agencyId', '==', agencyId),
      where('status', 'in', ['pending', 'accepted']),
      orderBy('dispatchedAt', 'desc'),
      limit(100),
    )
  }

  itif(!!env)('agency admin can list the dispatches of their own agency', async () => {
    const list = await assertSucceeds(getDocs(agencyDispatchList('bfp')))
    expect(list.docs.map((d) => d.id)).toEqual(['dispatch-1'])
  })

  itif(!!env)('agency admin cannot list the dispatches of another agency', async () => {
    await assertFails(getDocs(agencyDispatchList('pcg')))
  })

  itif(!!env)('agency admin cannot list every dispatch', async () => {
    const db = authed(
      env,
      'bfp-admin',
      staffClaims({ role: 'agency_admin', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertFails(getDocs(collection(db, 'dispatches')))
  })

  itif(!!env)('other municipality admin cannot read dispatches', async () => {
    const db = authed(
      env,
      'some-other-admin',
      staffClaims({ role: 'municipal_admin', municipalityId: 'other' }),
    )
    await assertFails(getDoc(doc(db, 'dispatches/dispatch-1')))
  })

  itif(!!env)('assigned responder can read their dispatch', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertSucceeds(getDoc(doc(db, 'dispatches/dispatch-1')))
  })

  itif(!!env)('responder can query only their own dispatches', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertSucceeds(
      getDocs(
        query(
          collection(db, 'dispatches'),
          where('assignedTo.uid', '==', 'resp-1'),
          where('status', 'in', ['pending', 'accepted', 'acknowledged', 'en_route', 'on_scene']),
        ),
      ),
    )
  })

  itif(!!env)('responder cannot query another responder dispatch scope', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertFails(
      getDocs(
        query(
          collection(db, 'dispatches'),
          where('assignedTo.uid', '==', 'resp-2'),
          where('status', 'in', ['pending', 'accepted', 'acknowledged', 'en_route', 'on_scene']),
        ),
      ),
    )
  })

  itif(!!env)('responder can update status with valid transition', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertSucceeds(
      updateDoc(doc(db, 'dispatches/dispatch-1'), { status: 'acknowledged', updatedAt: ts }),
    )
  })

  itif(!!env)('responder cannot update with invalid status transition', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertFails(
      updateDoc(doc(db, 'dispatches/dispatch-1'), { status: 'resolved', updatedAt: ts }),
    )
  })
})

describe('dispatch_contacts rules (the reporter phone number)', () => {
  const contactPath = 'dispatch_contacts/dispatch-1'
  const bfp = { municipalityId: 'daet', agencyId: 'bfp' }

  itif(!!env)('the assigned responder can read the number', async () => {
    const db = authed(env, 'resp-1', staffClaims({ role: 'responder', ...bfp }))
    await assertSucceeds(getDoc(doc(db, contactPath)))
  })

  itif(!!env)('another responder of the same agency cannot', async () => {
    await seedActiveAccount(env!, { uid: 'resp-3', role: 'responder', ...bfp })
    const db = authed(env, 'resp-3', staffClaims({ role: 'responder', ...bfp }))
    await assertFails(getDoc(doc(db, contactPath)))
  })

  itif(!!env)('the agency admin can read the dispatch but not the number', async () => {
    const db = authed(env, 'bfp-admin', staffClaims({ role: 'agency_admin', ...bfp }))
    await assertSucceeds(getDoc(doc(db, 'dispatches/dispatch-1')))
    await assertFails(getDoc(doc(db, contactPath)))
    await assertFails(
      getDocs(query(collection(db, 'dispatch_contacts'), where('reportId', '==', 'report-1'))),
    )
  })

  itif(!!env)('a responder whose account is not active cannot', async () => {
    await env!.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'dispatch_contacts/dispatch-inactive'), {
        reportId: 'report-1',
        responderUid: 'resp-inactive',
        phone: '+639171234567',
      })
    })
    const db = authed(env, 'resp-inactive', staffClaims({ role: 'responder', ...bfp }))
    await assertFails(getDoc(doc(db, 'dispatch_contacts/dispatch-inactive')))
  })

  itif(!!env)('nobody can write it from an app', async () => {
    const db = authed(env, 'resp-1', staffClaims({ role: 'responder', ...bfp }))
    await assertFails(updateDoc(doc(db, contactPath), { phone: '+639170000000' }))
  })
})
