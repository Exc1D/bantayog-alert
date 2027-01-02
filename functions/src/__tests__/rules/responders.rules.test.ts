import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  arrayRemove,
  arrayUnion,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { dutyByOffice } from '../../domains/users/duty-by-office.js'
import { authed, createTestEnvSafe } from '../helpers/rules-harness.js'
import { seedActiveAccount, seedResponder, staffClaims, ts } from '../helpers/seed-factories.js'

let env: RulesTestEnvironment | undefined

const itif = (condition: boolean) =>
  condition ||
  process.env.FIRESTORE_EMULATOR_HOST ||
  process.env.FIREBASE_DATABASE_EMULATOR_HOST ||
  process.env.FIREBASE_STORAGE_EMULATOR_HOST
    ? it
    : it.skip

// The update rule checks these fields, which the default test record lacks.
const savedByCreateResponder = {
  municipalityId: 'daet',
  agencyId: 'bfp',
  availabilityStatus: 'available',
  updatedAt: ts,
}

beforeAll(async () => {
  env = await createTestEnvSafe('demo-phase-2-responders')
  if (!env) return
  await seedActiveAccount(env, {
    uid: 'daet-admin',
    role: 'municipal_admin',
    municipalityId: 'daet',
  })
  await seedActiveAccount(env, { uid: 'bfp-admin', role: 'agency_admin', agencyId: 'bfp' })
  await seedActiveAccount(env, { uid: 'pnp-admin', role: 'agency_admin', agencyId: 'pnp' })
  await seedActiveAccount(env, {
    uid: 'resp-1',
    role: 'responder',
    municipalityId: 'daet',
    agencyId: 'bfp',
  })
  await seedResponder(env, 'resp-1', savedByCreateResponder)
  await seedResponder(env, 'resp-2', savedByCreateResponder)
})

afterAll(async () => {
  await env?.cleanup()
})

describe('responders rules', () => {
  itif(!!env)('responder can read own document', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertSucceeds(getDoc(doc(db, 'responders/resp-1')))
  })

  itif(!!env)('responder cannot read other responder document', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertFails(getDoc(doc(db, 'responders/responder-2')))
  })

  // The same write as useRegisterFcmToken in the responder app. If it is refused,
  // the responder never gets a push alert for a dispatch.
  const phoneRegistration = {
    fcmTokens: arrayUnion('phone-token'),
    fcmTokenRegisteredAt: serverTimestamp(),
    hasFcmToken: true,
  }

  itif(!!env)('responder can register their own phone for alerts', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertSucceeds(setDoc(doc(db, 'responders/resp-1'), phoneRegistration, { merge: true }))
  })

  // Whoever has just been added is off duty. Their phone has to ring all the same.
  itif(!!env)(
    'somebody the office set off duty can register their phone and sign out',
    async () => {
      if (!env) return
      const offDuty = { ...savedByCreateResponder, ...dutyByOffice('off_duty') }
      await seedResponder(env, 'resp-1', offDuty)
      const db = authed(
        env,
        'resp-1',
        staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
      )
      const me = doc(db, 'responders/resp-1')
      await assertSucceeds(updateDoc(me, { ...phoneRegistration, updatedAt: Date.now() }))
      await assertSucceeds(
        updateDoc(me, { fcmTokens: arrayRemove('phone-token'), updatedAt: Date.now() }),
      )
    },
  )

  // Records from before the office wrote a reason. The app adds it with the first registration.
  itif(!!env)('an off-duty record without a reason is mended by registering a phone', async () => {
    if (!env) return
    await seedResponder(env, 'resp-1', {
      ...{ ...savedByCreateResponder, availabilityStatus: 'off_duty' },
    })
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    const me = doc(db, 'responders/resp-1')
    await assertFails(updateDoc(me, { ...phoneRegistration, updatedAt: Date.now() }))
    await assertSucceeds(
      updateDoc(me, {
        ...{ ...phoneRegistration, updatedAt: Date.now(), availabilityReason: 'Off duty' },
      }),
    )
  })

  // The same write as saveDuty in the responder app. If the second one is refused,
  // whoever takes a break can never be sent again.
  itif(!!env)('responder can go off duty and come back', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    const duty = (availabilityStatus: string, availabilityReason: string | null) =>
      updateDoc(doc(db, 'responders/resp-1'), {
        ...{ availabilityStatus, availabilityReason, updatedAt: Date.now() },
      })
    await assertSucceeds(duty('off_duty', 'My shift is over'))
    await assertSucceeds(duty('available', null))
    await assertSucceeds(duty('on_break', 'On a break'))
    await assertSucceeds(duty('available', null))
  })

  itif(!!env)('responder cannot register a phone on another responder', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertFails(setDoc(doc(db, 'responders/resp-2'), phoneRegistration, { merge: true }))
  })

  itif(!!env)('responder cannot change other fields while registering a phone', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertFails(
      setDoc(
        doc(db, 'responders/resp-1'),
        { ...phoneRegistration, agencyId: 'pnp' },
        { merge: true },
      ),
    )
  })

  itif(!!env)('municipality admin can read responders in their municipality', async () => {
    const db = authed(
      env,
      'daet-admin',
      staffClaims({ role: 'municipal_admin', municipalityId: 'daet' }),
    )
    await assertSucceeds(getDoc(doc(db, 'responders/resp-1')))
  })

  // The admin dispatch screens read this record to show who was sent.
  itif(!!env)('agency admin can read responders of their own agency only', async () => {
    const adminOf = (agencyId: string) =>
      authed(
        env,
        `${agencyId}-admin`,
        staffClaims({ role: 'agency_admin', municipalityId: 'daet', agencyId }),
      )
    await assertSucceeds(getDoc(doc(adminOf('bfp'), 'responders/resp-1')))
    await assertFails(getDoc(doc(adminOf('pnp'), 'responders/resp-1')))
  })

  itif(!!env)('responder writes are callable-only', async () => {
    const db = authed(
      env,
      'resp-1',
      staffClaims({ role: 'responder', municipalityId: 'daet', agencyId: 'bfp' }),
    )
    await assertFails(
      setDoc(doc(db, 'responders/new-responder'), {
        responderId: 'new-responder',
        municipalityId: 'daet',
        agencyId: 'bfp',
        createdAt: ts,
      }),
    )
  })
})
