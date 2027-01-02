import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'

vi.mock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))

interface SignIn {
  email?: string
  displayName?: string
  disabled?: boolean
  emailVerified?: boolean
  multiFactor?: { enrolledFactors: unknown[] | null }
  customClaims?: Record<string, unknown>
}

// The Auth emulator does not run in CI, so this is the smallest thing that behaves like it.
const signIns = vi.hoisted(() => new Map<string, SignIn>())
const signedOut = vi.hoisted(() => [] as string[])
const auth = vi.hoisted(() => {
  const find = (uid: string) => {
    const found = signIns.get(uid)
    if (!found) throw Object.assign(new Error('no user'), { code: 'auth/user-not-found' })
    return found
  }
  const refuseTaken = (email: string | undefined, uid?: string) => {
    for (const [other, one] of signIns) {
      if (email && other !== uid && one.email === email)
        throw Object.assign(new Error('taken'), { code: 'auth/email-already-exists' })
    }
  }
  return {
    createUser: vi.fn((person: SignIn) =>
      Promise.resolve().then(() => {
        refuseTaken(person.email)
        const uid = `new-${String(signIns.size)}`
        signIns.set(uid, { ...person })
        return { uid }
      }),
    ),
    getUser: vi.fn((uid: string) => Promise.resolve({ uid, ...find(uid) })),
    updateUser: vi.fn((uid: string, change: SignIn) => {
      refuseTaken(change.email, uid)
      signIns.set(uid, { ...find(uid), ...change })
      return Promise.resolve({ uid })
    }),
    setCustomUserClaims: vi.fn((uid: string, customClaims: Record<string, unknown>) => {
      signIns.set(uid, { ...find(uid), customClaims })
      return Promise.resolve()
    }),
    revokeRefreshTokens: vi.fn((uid: string) => {
      signedOut.push(uid)
      return Promise.resolve()
    }),
    deleteUser: vi.fn((uid: string) => {
      signIns.delete(uid)
      return Promise.resolve()
    }),
  }
})
vi.mock('../../../admin-init.js', () => ({ adminAuth: auth, adminDb: {} }))

import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { createResponderCore } from '../create-responder.js'
import { createUserCore } from '../create-user.js'
import { saveAgencyCore } from '../save-agency.js'
import { updateAccountCore } from '../update-account.js'
import { resetUserTotpCore, setUserStatusCore } from '../user-management.js'
import { setResponderAccountStatusCore } from '../responder-roster.js'

const db = adminTestDb('accounts-test')
const NOW = Timestamp.fromMillis(1_800_000_000_000)
const province = { uid: 'province', claims: { role: 'provincial_superadmin' } }
const town = { uid: 'town', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const fire = {
  uid: 'fire',
  claims: { role: 'agency_admin', agencyId: 'bfp-daet', municipalityId: 'daet' },
}
const police = { uid: 'police', claims: { role: 'agency_admin', agencyId: 'pnp-daet' } }
const key = () => ({ idempotencyKey: crypto.randomUUID(), now: NOW })
const read = async (path: string) => (await db.doc(path).get()).data()

const ANA = {
  displayName: 'Ana Reyes',
  email: 'ana@example.com',
  phone: '+639171234567',
  agencyId: 'bfp-daet',
  municipalityId: 'daet',
}
const addAna = (actor: typeof town | typeof province | typeof fire = town) =>
  createResponderCore(db, { ...ANA, actor, ...key() })
const addOffice = (email = 'chief@example.com') =>
  createUserCore(db, {
    displayName: 'Chief',
    email,
    phone: '+639170000000',
    role: 'municipal_admin',
    municipalityId: 'daet',
    actor: province,
    ...key(),
  })

let available = false
beforeAll(async () => {
  available = await fetch('http://127.0.0.1:8081').then(
    (response) => response.ok,
    () => false,
  )
})
beforeEach(async () => {
  signIns.clear()
  signedOut.length = 0
  if (!available) return
  await db.doc('agencies/bfp-daet').set({ displayName: 'BFP Daet', shortCode: 'BFP' })
  await db.doc('agencies/pnp-daet').set({ displayName: 'PNP Daet', shortCode: 'PNP' })
})
afterEach(async () => {
  if (!available) return
  for (const collection of await db.listCollections()) await db.recursiveDelete(collection)
})

const test = (name: string, run: () => Promise<void>) => {
  it(name, async ({ skip }) => {
    if (!available) skip()
    await run()
  })
}

describe('adding somebody', () => {
  test('gives a responder a sign-in that the responder app accepts', async () => {
    const { uid } = await addAna()
    expect(signIns.get(uid)).toMatchObject({
      email: 'ana@example.com',
      customClaims: { role: 'responder', agencyId: 'bfp-daet', municipalityId: 'daet' },
    })
    // A number on the sign-in would clash with the same person's citizen account.
    expect(signIns.get(uid)).not.toHaveProperty('phoneNumber')
    expect(await read(`responders/${uid}`)).toMatchObject({
      email: 'ana@example.com',
      phone: '+639171234567',
      accountStatus: 'active',
    })
    expect(await read(`active_accounts/${uid}`)).toMatchObject({ accountStatus: 'active' })
  })

  test('refuses an email that is taken, in words, and leaves nothing behind', async () => {
    await addAna()
    await expect(addAna()).rejects.toThrow('This email already has an account')
    expect((await db.collection('responders').get()).size).toBe(1)
  })

  test('takes the sign-in back when the rest could not be saved', async () => {
    auth.setCustomUserClaims.mockRejectedValueOnce(new Error('down'))
    await expect(addAna()).rejects.toThrow('down')
    expect(signIns.size).toBe(0)
  })

  test('lets the province add an office account', async () => {
    const { uid } = await addOffice()
    expect(await read(`users/${uid}`)).toMatchObject({
      role: 'municipal_admin',
      municipalityId: 'daet',
      email: 'chief@example.com',
      status: 'active',
    })
  })

  test('refuses an agency that does not exist', async () => {
    await expect(
      createResponderCore(db, { ...ANA, agencyId: 'nope', actor: province, ...key() }),
    ).rejects.toThrow('Agency not found')
  })
})

describe('changing somebody', () => {
  const change = (
    uid: string,
    what: object,
    actor: typeof town | typeof province | typeof police | typeof fire = town,
  ) => updateAccountCore(db, { uid, ...what, actor, ...key() })

  test('corrects a name and a number everywhere, without signing them out', async () => {
    const { uid } = await addAna()
    await change(uid, { displayName: 'Ana R. Cruz', phone: '+639179999999' })
    const now = { displayName: 'Ana R. Cruz', phone: '+639179999999' }
    expect(await read(`responders/${uid}`)).toMatchObject(now)
    expect(await read(`users/${uid}`)).toMatchObject(now)
    expect(signIns.get(uid)).toMatchObject({ displayName: 'Ana R. Cruz' })
    expect(signedOut).toEqual([])
  })

  test('says what they can do, and nothing else changes', async () => {
    const { uid } = await addAna()
    await change(uid, { specializations: ['medical', 'water'] })
    expect(await read(`responders/${uid}`)).toMatchObject({
      ...{ specializations: ['medical', 'water'], email: 'ana@example.com' },
    })
    expect(await read(`users/${uid}`)).not.toHaveProperty('specializations')
    await change(uid, { specializations: [] })
    expect(await read(`responders/${uid}`)).toMatchObject({ specializations: [] })
    expect(signedOut).toEqual([])
  })

  test('a new email has to be proven again, and ends the old sign-in', async () => {
    const { uid } = await addAna()
    await change(uid, { email: 'Ana.New@example.com' })
    expect(signIns.get(uid)).toMatchObject({ email: 'ana.new@example.com', emailVerified: false })
    expect(await read(`responders/${uid}`)).toMatchObject({ email: 'ana.new@example.com' })
    expect(signedOut).toEqual([uid])
  })

  test('another agency or town changes what they may see at once', async () => {
    const { uid } = await addAna()
    await change(uid, { agencyId: 'pnp-daet' })
    expect(signIns.get(uid)?.customClaims).toMatchObject({ agencyId: 'pnp-daet' })
    expect(await read(`active_accounts/${uid}`)).toMatchObject({ agencyId: 'pnp-daet' })
    expect(await read(`responders/${uid}`)).toMatchObject({ agencyId: 'pnp-daet' })
    expect(signedOut).toEqual([uid])
  })

  test('nobody is moved or signed out in the middle of a job', async () => {
    const { uid } = await addAna()
    await db.doc('dispatches/d1').set({ assignedTo: { uid }, status: 'en_route' })
    await expect(change(uid, { agencyId: 'pnp-daet' })).rejects.toThrow('on a job now')
    await expect(change(uid, { email: 'x@example.com' })).rejects.toThrow('on a job now')
    await change(uid, { phone: '+639171111111' })
  })

  test('only whoever manages them may, before and after', async () => {
    const { uid } = await addAna()
    await expect(change(uid, { phone: '+639171111111' }, police)).rejects.toThrow(
      'not one of yours',
    )
    await expect(change(uid, { municipalityId: 'labo' })).rejects.toThrow('not one of yours')
    await expect(change(uid, { municipalityId: 'labo' }, fire)).rejects.toThrow('jurisdiction')
    await change(uid, { municipalityId: 'labo' }, province)
  })

  test('only the province changes an office account', async () => {
    const { uid } = await addOffice()
    await expect(change(uid, { email: 'x@example.com' })).rejects.toThrow('not one of yours')
    await change(uid, { displayName: 'New chief' }, province)
    expect(await read(`users/${uid}`)).toMatchObject({ displayName: 'New chief' })
    // It would say "saved", and nothing would be.
    await expect(change(uid, { specializations: ['medical'] }, province)).rejects.toThrow(
      'only a responder',
    )
  })

  test('puts the old email back when the rest could not be saved', async () => {
    const { uid } = await addAna()
    await db.collection('responders').doc(uid).delete()
    await expect(change(uid, { email: 'x@example.com' })).rejects.toThrow()
    expect(signIns.get(uid)).toMatchObject({ email: 'ana@example.com' })
  })
})

describe('closing and opening an account', () => {
  const responder = (uid: string, targetStatus: 'active' | 'suspended' | 'revoked') =>
    setResponderAccountStatusCore(db, { uid, targetStatus, actor: town, ...key() })

  test('a paused responder loses access at once, and gets it back', async () => {
    const { uid } = await addAna()
    await responder(uid, 'suspended')
    // The database rules look here, not at the sign-in, which stays good for an hour.
    expect(await read(`active_accounts/${uid}`)).toMatchObject({ accountStatus: 'suspended' })
    expect(signIns.get(uid)).toMatchObject({ disabled: true })
    await responder(uid, 'active')
    expect(await read(`active_accounts/${uid}`)).toMatchObject({ accountStatus: 'active' })
    expect(signIns.get(uid)).toMatchObject({ disabled: false })
  })

  test('nobody is cut off in the middle of a job', async () => {
    const { uid } = await addAna()
    await db.doc('dispatches/d1').set({ assignedTo: { uid }, status: 'on_scene' })
    await expect(responder(uid, 'suspended')).rejects.toThrow('on a job now')
    await expect(responder(uid, 'revoked')).rejects.toThrow('on a job now')
    expect(await read(`active_accounts/${uid}`)).toMatchObject({ accountStatus: 'active' })
    await db.doc('dispatches/d1').update({ status: 'resolved' })
    await responder(uid, 'suspended')
  })

  const office = (
    uid: string,
    status: 'active' | 'suspended' | 'revoked',
    actor: typeof town | typeof province = province,
  ) => setUserStatusCore(db, status, { uid, actor, ...key() })

  test('the same for an office account', async () => {
    const { uid } = await addOffice()
    await office(uid, 'suspended')
    expect(await read(`active_accounts/${uid}`)).toMatchObject({ accountStatus: 'suspended' })
    expect(await read(`users/${uid}`)).toMatchObject({ status: 'suspended' })
    expect(signIns.get(uid)).toMatchObject({ disabled: true })
    await office(uid, 'active')
    expect(signIns.get(uid)).toMatchObject({
      disabled: false,
      customClaims: { accountStatus: 'active', municipalityId: 'daet' },
    })
    await office(uid, 'revoked')
    await expect(office(uid, 'active')).rejects.toThrow('Only a paused account')
  })

  test('a town closes its own office accounts, never another town’s or the province', async () => {
    const { uid } = await addOffice()
    const labo = { uid: 'labo', claims: { role: 'municipal_admin', municipalityId: 'labo' } }
    await expect(office(uid, 'suspended', labo)).rejects.toThrow('not one of yours')
    const { uid: boss } = await createUserCore(db, {
      ...{ displayName: 'Boss', email: 'boss@example.com', phone: '+639170000001' },
      ...{ role: 'provincial_superadmin' as const, actor: province, ...key() },
    })
    await expect(office(boss, 'suspended', town)).rejects.toThrow('not one of yours')
    await office(uid, 'suspended', town)
  })

  test('says so when there is no such account', async () => {
    await expect(office('nobody', 'suspended')).rejects.toThrow('No office or responder account')
  })

  test('nobody can lock themselves out', async () => {
    await expect(office('province', 'suspended')).rejects.toThrow('your own account')
  })
})

describe('a lost phone', () => {
  const reset = (uid: string, actor: typeof town | typeof fire | typeof police) =>
    resetUserTotpCore(db, { uid, actor, ...key() })

  test('takes the second step off, so they can set it up again', async () => {
    const { uid } = await addAna()
    signIns.set(uid, {
      ...signIns.get(uid),
      multiFactor: { enrolledFactors: [{ factorId: 'totp' }] },
    })
    expect(await reset(uid, fire)).toEqual({ uid, wasOn: true })
    expect(signIns.get(uid)?.multiFactor?.enrolledFactors ?? []).toEqual([])
    expect(signedOut).toEqual([uid])
    expect(await reset(uid, fire)).toEqual({ uid, wasOn: false })
  })

  test('not for somebody else’s people', async () => {
    const { uid } = await addAna()
    await expect(reset(uid, police)).rejects.toThrow('not one of yours')
  })
})

describe('agencies', () => {
  const save = (what: { agencyId?: string; displayName: string; shortCode: 'BFP' | 'OTHER' }) =>
    saveAgencyCore(db, { ...what, actor: province, ...key() })

  test('adds one, under an id that says whose it is', async () => {
    const { agencyId } = await saveAgencyCore(db, {
      displayName: 'BFP Labo',
      shortCode: 'BFP',
      municipalityId: 'labo',
      actor: province,
      ...key(),
    })
    expect(agencyId).toBe('bfp-labo')
    expect(await read('agencies/bfp-labo')).toMatchObject({
      displayName: 'BFP Labo',
      shortCode: 'BFP',
      jurisdiction: 'municipal',
    })
  })

  test('never writes over one that is there', async () => {
    await save({ displayName: 'Daet Rescue', shortCode: 'OTHER' })
    await expect(save({ displayName: 'Daet  rescue', shortCode: 'OTHER' })).rejects.toThrow(
      'This agency is already there',
    )
  })

  test('changes its name and keeps its people', async () => {
    await save({ agencyId: 'bfp-daet', displayName: 'Daet Fire Station', shortCode: 'BFP' })
    expect(await read('agencies/bfp-daet')).toMatchObject({ displayName: 'Daet Fire Station' })
  })

  test('keeps the number of the office until somebody empties it', async () => {
    const what = { agencyId: 'bfp-daet', displayName: 'BFP Daet', shortCode: 'BFP' as const }
    const phone = async (contactPhone?: string) => {
      await saveAgencyCore(db, {
        ...{ ...what, actor: province, ...key() },
        ...(contactPhone !== undefined && { contactPhone }),
      })
      return (await read('agencies/bfp-daet'))?.contactPhone as unknown
    }
    expect(await phone('(054) 721-0911')).toBe('(054) 721-0911')
    expect(await phone()).toBe('(054) 721-0911')
    expect(await phone('')).toBeUndefined()
  })
})
