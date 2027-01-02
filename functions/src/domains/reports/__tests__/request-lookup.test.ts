import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createHash } from 'node:crypto'
import { Timestamp } from 'firebase-admin/firestore'

const { mockCheckRateLimit, mockFirestore, onCallMock } = vi.hoisted(() => ({
  mockCheckRateLimit: vi.fn(),
  mockFirestore: vi.fn(),
  onCallMock: vi.fn((_config: unknown, handler: unknown) => handler),
}))

vi.mock('firebase-functions/v2/https', async () => {
  const actual = await vi.importActual<typeof import('firebase-functions/v2/https')>(
    'firebase-functions/v2/https',
  )
  return { ...actual, onCall: onCallMock }
})

vi.mock('firebase-admin/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase-admin/firestore')>(
    'firebase-admin/firestore',
  )
  return { ...actual, getFirestore: mockFirestore }
})

vi.mock('../../shared/rate-limit.js', () => ({
  checkRateLimit: mockCheckRateLimit,
}))

import { requestLookup, requestLookupImpl } from '../request-lookup.js'

const mockGet = vi.fn()
const mockEventsGet = vi.fn()

function db() {
  return {
    collection: (name: string) =>
      name === 'report_events'
        ? { where: () => ({ limit: () => ({ get: mockEventsGet }) }) }
        : { doc: () => ({ get: mockGet }) },
  }
}

beforeEach(() => {
  // Nobody has written anything yet.
  mockGet.mockReset().mockResolvedValue({ exists: false, data: () => undefined })
  mockEventsGet.mockReset()
  mockEventsGet.mockResolvedValue({ docs: [] })
  mockCheckRateLimit.mockResolvedValue({
    allowed: true,
    remaining: 29,
    retryAfterSeconds: 0,
  })
  mockFirestore.mockReturnValue(db())
})

describe('requestLookupImpl — both-codes path', () => {
  const secret = 'abc'
  const tokenHash = createHash('sha256').update(secret).digest('hex')

  it('returns NOT_FOUND when the public ref does not exist', async () => {
    mockGet.mockResolvedValue({ exists: false, data: () => undefined })
    await expect(
      requestLookupImpl({ db: db() as never, data: { publicRef: 'a1b2c3d4', secret } }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns FORBIDDEN on secret mismatch', async () => {
    mockGet.mockResolvedValue({
      exists: true,
      data: () => ({ reportId: 'r1', tokenHash: 'x'.repeat(64), expiresAt: Date.now() + 1e6 }),
    })
    await expect(
      requestLookupImpl({ db: db() as never, data: { publicRef: 'a1b2c3d4', secret: 'wrong' } }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('returns NOT_FOUND when expired', async () => {
    mockGet.mockResolvedValue({
      exists: true,
      data: () => ({ reportId: 'r1', tokenHash, expiresAt: Date.now() - 1 }),
    })
    await expect(
      requestLookupImpl({ db: db() as never, data: { publicRef: 'a1b2c3d4', secret } }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns status + publicRef on success', async () => {
    mockGet
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({ reportId: 'r1', tokenHash, expiresAt: Date.now() + 1e6 }),
      })
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({
          status: 'verified',
          municipalityLabel: 'Daet',
          submittedAt: 1713350400000,
          updatedAt: 1713350401000,
        }),
      })
    const result = await requestLookupImpl({
      db: db() as never,
      data: { publicRef: 'a1b2c3d4', secret },
    })
    expect(result).toEqual({
      publicRef: 'a1b2c3d4',
      status: 'verified',
      lastStatusAt: 1713350401000,
      municipalityLabel: 'Daet',
      history: [],
      talk: [],
    })
    // Status-only callers (the report list) do not pay for the history read.
    expect(mockEventsGet).not.toHaveBeenCalled()
  })
})

describe('requestLookupImpl — status history', () => {
  const secret = 'abc'
  const tokenHash = createHash('sha256').update(secret).digest('hex')

  it('returns when each status was reached, oldest first, and nothing about who did it', async () => {
    mockGet
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({ reportId: 'r1', tokenHash, expiresAt: Date.now() + 1e6 }),
      })
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({ status: 'assigned', municipalityLabel: 'Daet', updatedAt: 3000 }),
      })
    const event = (data: Record<string, unknown>) => ({ data: () => data })
    mockEventsGet.mockResolvedValue({
      docs: [
        event({ to: 'assigned', at: Timestamp.fromMillis(3000), actor: 'admin-uid-1' }),
        event({ to: 'new', at: 1000, actor: 'system' }),
        event({ to: 'awaiting_verify', at: 2000, actor: 'admin-uid-1', reason: 'internal' }),
        event({ to: 'verified', at: 'not-a-time' }),
        event({ at: 2500 }),
      ],
    })

    const result = await requestLookupImpl({
      db: db() as never,
      data: { publicRef: 'a1b2c3d4', secret, includeHistory: true },
    })

    expect(result.history).toEqual([
      { status: 'new', at: 1000 },
      { status: 'awaiting_verify', at: 2000 },
      { status: 'assigned', at: 3000 },
    ])
  })

  it('still answers with the status when the history cannot be read', async () => {
    mockGet
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({ reportId: 'r1', tokenHash, expiresAt: Date.now() + 1e6 }),
      })
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({ status: 'verified', municipalityLabel: 'Daet', updatedAt: 2000 }),
      })
    mockEventsGet.mockRejectedValue(new Error('unavailable'))

    const result = await requestLookupImpl({
      db: db() as never,
      data: { publicRef: 'a1b2c3d4', secret, includeHistory: true },
    })

    expect(result.status).toBe('verified')
    expect(result.history).toEqual([])
  })

  function seedReport(status: string) {
    mockGet
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({ reportId: 'r1', tokenHash, expiresAt: Date.now() + 1e6 }),
      })
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({ status, municipalityLabel: 'Daet', updatedAt: 3000 }),
      })
  }
  const event = (data: Record<string, unknown>) => ({ data: () => data })
  const lookupWithHistory = () =>
    requestLookupImpl({
      db: db() as never,
      data: { publicRef: 'a1b2c3d4', secret, includeHistory: true },
    })

  it("names a citizen's withdrawal by the report status it leaves, cancelled", async () => {
    seedReport('cancelled')
    mockEventsGet.mockResolvedValue({
      docs: [event({ to: 'new', at: 1000 }), event({ to: 'citizen_cancelled', at: 3000 })],
    })

    const result = await lookupWithHistory()

    expect(result.history).toEqual([
      { status: 'new', at: 1000 },
      { status: 'cancelled', at: 3000 },
    ])
  })

  it('drops times no date can show, instead of breaking the tracking screen', async () => {
    seedReport('verified')
    mockEventsGet.mockResolvedValue({
      docs: [event({ to: 'new', at: 1000 }), event({ to: 'verified', at: 9e15 })],
    })

    const result = await lookupWithHistory()

    expect(result.history).toEqual([{ status: 'new', at: 1000 }])
  })

  it('answers without history when the history read is too slow', async () => {
    vi.useFakeTimers()
    try {
      seedReport('verified')
      mockEventsGet.mockReturnValue(new Promise(() => undefined))
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)

      const pending = lookupWithHistory()
      await vi.advanceTimersByTimeAsync(3000)
      const result = await pending

      expect(result.status).toBe('verified')
      expect(result.history).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('requestLookupImpl — secret-only path', () => {
  const secret = 'abc'

  it('returns UNAUTHORIZED when auth is absent', async () => {
    await expect(
      requestLookupImpl({ db: db() as never, data: { secret }, auth: undefined }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('returns NOT_FOUND when secret_lookup doc does not exist', async () => {
    mockGet.mockResolvedValue({ exists: false, data: () => undefined })
    await expect(
      requestLookupImpl({ db: db() as never, data: { secret }, auth: { uid: 'u1' } }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns NOT_FOUND when secret_lookup entry is expired', async () => {
    mockGet.mockResolvedValue({
      exists: true,
      data: () => ({ publicRef: 'a1b2c3d4', reportId: 'r1', expiresAt: Date.now() - 1 }),
    })
    await expect(
      requestLookupImpl({ db: db() as never, data: { secret }, auth: { uid: 'u1' } }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns status + publicRef on success', async () => {
    mockGet
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({ publicRef: 'a1b2c3d4', reportId: 'r1', expiresAt: Date.now() + 1e6 }),
      })
      .mockResolvedValueOnce({
        exists: true,
        data: () => ({
          status: 'awaiting_verify',
          municipalityLabel: 'Daet',
          submittedAt: 1713350400000,
          updatedAt: 1713350401000,
        }),
      })
    const result = await requestLookupImpl({
      db: db() as never,
      data: { secret },
      auth: { uid: 'u1' },
    })
    expect(result).toEqual({
      publicRef: 'a1b2c3d4',
      status: 'awaiting_verify',
      lastStatusAt: 1713350401000,
      municipalityLabel: 'Daet',
      history: [],
      talk: [],
    })
  })
})

describe('requestLookup callable', () => {
  it('does not leak unexpected backend error messages to public callers', async () => {
    mockGet.mockRejectedValueOnce(new Error('index secret_lookup/private missing in prod'))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const handler = requestLookup as unknown as (request: {
      auth?: { uid: string } | undefined
      data: unknown
      rawRequest: { ip?: string }
    }) => Promise<unknown>

    try {
      await expect(
        handler({
          auth: undefined,
          data: { publicRef: 'a1b2c3d4', secret: 'abc' },
          rawRequest: { ip: '203.0.113.10' },
        }),
      ).rejects.toMatchObject({
        code: 'internal',
        message: 'Lookup failed.',
      })
    } finally {
      consoleError.mockRestore()
    }
  })
})
