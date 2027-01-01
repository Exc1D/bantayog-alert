import { beforeEach, expect, it, vi } from 'vitest'
import { z } from 'zod'

const status = vi.hoisted((): { now: string | undefined } => ({ now: 'active' }))
vi.mock('../../../admin-init.js', () => ({
  adminDb: {
    collection: () => ({
      doc: () => ({
        get: () => Promise.resolve({ data: () => status.now && { accountStatus: status.now } }),
      }),
    }),
  },
}))
vi.mock('../enforce-rate-limit.js', () => ({ enforceRateLimit: () => Promise.resolve() }))
vi.mock('firebase-functions/v2/https', async (actual) => ({
  ...(await actual<typeof import('firebase-functions/v2/https')>()),
  onCall: (_: unknown, handler: unknown) => handler,
}))

import { adminCallable } from '../admin-callable.js'

const core = vi.fn(() => Promise.resolve('done'))
const action = adminCallable({
  name: 'action',
  roles: ['municipal_admin'],
  schema: z.object({}),
  core,
}) as unknown as (request: unknown) => Promise<string>
// What a browser still holds for up to an hour after the account was paused.
const oldToken = { role: 'municipal_admin', municipalityId: 'daet', accountStatus: 'active' }
const call = () => action({ auth: { uid: 'a', token: oldToken }, data: {} })

beforeEach(() => {
  core.mockClear()
})

it('lets an active admin through', async () => {
  status.now = 'active'
  await expect(call()).resolves.toBe('done')
})

it.each(['suspended', 'revoked', undefined])(
  'refuses an old token when the account is %s now',
  async (now) => {
    status.now = now
    await expect(call()).rejects.toThrow('account not active')
    expect(core).not.toHaveBeenCalled()
  },
)
