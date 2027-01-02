import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const send = vi.hoisted(() => vi.fn(() => Promise.resolve('id')))
vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ send }) }))
vi.mock('../../ops/audit-stream.js', () => ({ streamAuditEvent: vi.fn() }))

import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'
import { endAlertCore } from '../callables.js'

const db = adminTestDb('end-alert-test')
const daet = { uid: 'dina', claims: { role: 'municipal_admin', municipalityId: 'daet' } }
const province = { uid: 'pia', claims: { role: 'provincial_superadmin' } }

const seed = (towns: string[], visibility = 'public') =>
  db.collection('alerts').doc('a1').set({
    hazardType: 'flood',
    message: 'Go up.',
    affectedMunicipalityIds: towns,
    visibility,
  })

beforeEach(() => {
  send.mockClear()
  vi.stubEnv('FUNCTIONS_EMULATOR', 'false')
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('ending a warning', () => {
  it('ends it now and tells the phones once, also when it is sent twice', async () => {
    await seed(['daet'])
    await endAlertCore(db, { alertId: 'a1', message: 'You can go home.' }, daet)
    await endAlertCore(db, { alertId: 'a1', message: 'You can go home.' }, daet)

    const warning = (await db.collection('alerts').doc('a1').get()).data()
    expect(warning).toMatchObject({
      endedBy: 'dina',
      endMessage: 'You can go home.',
      visibility: 'public',
    })
    expect(warning?.effectiveUntil).toBeLessThanOrEqual(Date.now())
    // Once in each language.
    expect(send).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        notification: { title: 'It is over. Flood warning: Daet', body: 'You can go home.' },
      }),
    )
  })

  it('leaves a warning for several towns to the province', async () => {
    await seed(['daet', 'labo'])
    await expect(endAlertCore(db, { alertId: 'a1' }, daet)).rejects.toMatchObject({
      code: 'permission-denied',
    })
    await expect(endAlertCore(db, { alertId: 'a1' }, province)).resolves.toBeDefined()
  })

  it('rings nobody about a warning that was hidden', async () => {
    await seed(['daet'], 'internal')
    await endAlertCore(db, { alertId: 'a1' }, daet)
    expect(send).not.toHaveBeenCalled()
  })
})
