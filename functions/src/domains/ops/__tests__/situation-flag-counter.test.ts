import { describe, expect, it, vi } from 'vitest'

const { mockLog, mockRunTransaction } = vi.hoisted(() => ({
  mockLog: vi.fn(),
  mockRunTransaction: vi.fn(),
}))

vi.mock('firebase-functions/v2/firestore', () => ({
  onDocumentCreated: vi.fn((_opts: unknown, fn: unknown) => fn),
}))

vi.mock('../../../admin-init.js', () => ({
  adminDb: {
    collection: vi.fn(() => ({ doc: vi.fn((id: string) => ({ id })) })),
    runTransaction: mockRunTransaction,
  },
}))

vi.mock('@bantayog/shared-validators', async () => {
  const actual = await vi.importActual<typeof import('@bantayog/shared-validators')>(
    '@bantayog/shared-validators',
  )
  return {
    ...actual,
    logDimension: vi.fn(() => mockLog),
  }
})

import { situationFlagCounter } from '../situation-flag-counter.js'

// What it counts is tested with a real database, in community.test.ts.
describe('situationFlagCounter trigger', () => {
  const handler = situationFlagCounter as unknown as (event: {
    params: { updateId: string; reportId: string }
  }) => Promise<void>

  it('logs the failure and rethrows when the transaction fails', async () => {
    mockRunTransaction.mockRejectedValueOnce(new Error('firestore unavailable'))

    await expect(handler({ params: { updateId: 'sit-1', reportId: 'report-1' } })).rejects.toThrow(
      'firestore unavailable',
    )

    expect(mockLog).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'ERROR',
        code: 'situation.flag_counter_failed',
        data: { updateId: 'sit-1', error: 'firestore unavailable' },
      }),
    )
  })
})
