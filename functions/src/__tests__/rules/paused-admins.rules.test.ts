import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { authed, createTestEnvSafe } from '../helpers/rules-harness.js'
import { seedActiveAccount, staffClaims } from '../helpers/seed-factories.js'

let env: RulesTestEnvironment | undefined

const SEEN = ['reports/r1', 'report_ops/r1', 'report_private/r1', 'responders/c1', 'users/c1']

beforeAll(async () => {
  env = await createTestEnvSafe('demo-paused-admins')
  await env?.withSecurityRulesDisabled(async (ctx) => {
    const about = { municipalityId: 'daet', agencyId: 'bfp', agencyIds: ['bfp'] }
    for (const path of SEEN) await setDoc(doc(ctx.firestore(), path), about)
  })
})
afterAll(() => env?.cleanup())

// Their old sign-in stays good for up to an hour, so the rules have to look.
describe.each([
  ['municipal_admin', SEEN],
  ['agency_admin', ['report_ops/r1', 'responders/c1']],
  ['provincial_superadmin', ['reports/r1', 'report_ops/r1', 'responders/c1', 'users/c1']],
] as const)('a %s', (role, paths) => {
  it('reads until the account is paused, and nothing after that', async (ctx) => {
    if (!env) return ctx.skip()
    const claims = staffClaims({ role, municipalityId: 'daet', agencyId: 'bfp' })
    const db = authed(env, role, claims)
    await seedActiveAccount(env, { uid: role, role })
    for (const path of paths) await assertSucceeds(getDoc(doc(db, path)))
    await seedActiveAccount(env, { uid: role, role, accountStatus: 'suspended' })
    for (const path of paths) await assertFails(getDoc(doc(db, path)))
  })
})
