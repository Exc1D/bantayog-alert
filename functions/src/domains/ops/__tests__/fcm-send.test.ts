import { describe, it, expect, vi, beforeEach } from 'vitest'

const {
  mockSendEachForMulticast,
  mockCollection,
  mockDoc,
  mockGet,
  mockUpdate,
  mockRunTransaction,
} = vi.hoisted(() => {
  return {
    mockSendEachForMulticast: vi.fn(),
    mockCollection: vi.fn(),
    mockDoc: vi.fn(),
    mockGet: vi.fn(),
    mockUpdate: vi.fn(),
    mockRunTransaction: vi.fn(),
  }
})

vi.mock('firebase-admin/messaging', () => ({
  getMessaging: vi.fn(() => ({
    sendEachForMulticast: mockSendEachForMulticast,
  })),
}))

vi.mock('../../../admin-init.js', () => ({
  adminDb: {
    collection: mockCollection.mockReturnValue({
      doc: mockDoc.mockReturnValue({
        get: mockGet,
        update: mockUpdate,
      }),
    }),
    runTransaction: mockRunTransaction,
  },
}))

import { sendFcmToResponder } from '../fcm-send.js'
import { FieldValue } from 'firebase-admin/firestore'

function setupTransactionMock(currentTokens: string[]) {
  const txUpdate = vi.fn()
  mockRunTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ fcmTokens: currentTokens }),
      }),
      update: txUpdate,
    }
    await fn(tx)
    return undefined
  })
  return { txUpdate }
}

describe('sendFcmToResponder', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns warning when responder document does not exist', async () => {
    mockGet.mockResolvedValueOnce({ exists: false })

    const result = await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })
    expect(result.warnings).toEqual(['fcm_no_token'])
  })

  it('returns warning when responder has no tokens', async () => {
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({ fcmTokens: [] }) })

    const result = await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })
    expect(result.warnings).toEqual(['fcm_no_token'])
  })

  it('sends multicast and returns empty warnings on success', async () => {
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({ fcmTokens: ['token1'] }) })
    mockSendEachForMulticast.mockResolvedValueOnce({
      responses: [{ success: true }],
    })

    const result = await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })
    expect(result.warnings).toEqual([])
    expect(mockSendEachForMulticast).toHaveBeenCalledWith(
      expect.objectContaining({
        tokens: ['token1'],
        notification: { title: 'T', body: 'B' },
      }),
    )
  })

  it('wakes a sleeping phone, loudly, on every kind of phone', async () => {
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({ fcmTokens: ['token1'] }) })
    mockSendEachForMulticast.mockResolvedValueOnce({ responses: [{ success: true }] })

    await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })

    expect(mockSendEachForMulticast).toHaveBeenCalledWith(
      expect.objectContaining({
        android: expect.objectContaining({
          priority: 'high',
          notification: { channelId: 'calls' },
        }) as unknown,
        webpush: { headers: { Urgency: 'high', TTL: '14400' } },
        apns: {
          headers: { 'apns-priority': '10' },
          payload: { aps: { sound: 'default', 'interruption-level': 'time-sensitive' } },
        },
      }),
    )
  })

  it('sends the same urgent message again when the first try fails', async () => {
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({ fcmTokens: ['token1'] }) })
    mockSendEachForMulticast
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ responses: [{ success: true }] })

    await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })

    const [first, second] = mockSendEachForMulticast.mock.calls
    expect(second).toEqual(first)
  })

  it('removes invalid tokens on failure', async () => {
    mockGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ fcmTokens: ['valid', 'invalid'] }),
    })
    mockSendEachForMulticast.mockResolvedValueOnce({
      responses: [
        { success: true },
        { success: false, error: { code: 'messaging/invalid-registration-token' } },
      ],
    })

    const arrayRemoveSpy = vi
      .spyOn(FieldValue, 'arrayRemove')
      .mockReturnValue('array_remove_mock' as any) // eslint-disable-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument

    const { txUpdate } = setupTransactionMock(['valid', 'invalid'])

    const result = await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })
    expect(result.warnings).toEqual(['fcm_one_token_invalid'])
    expect(txUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        fcmTokens: 'array_remove_mock',
        hasFcmToken: true,
      }),
    )
    expect(arrayRemoveSpy).toHaveBeenCalledWith('invalid')
  })

  it('clears hasFcmToken when all tokens are invalid', async () => {
    mockGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ fcmTokens: ['invalid1', 'invalid2'] }),
    })
    mockSendEachForMulticast.mockResolvedValueOnce({
      responses: [
        { success: false, error: { code: 'messaging/invalid-registration-token' } },
        { success: false, error: { code: 'messaging/registration-token-not-registered' } },
      ],
    })

    const arrayRemoveSpy = vi
      .spyOn(FieldValue, 'arrayRemove')
      .mockReturnValue('array_remove_mock' as any) // eslint-disable-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument

    const { txUpdate } = setupTransactionMock(['invalid1', 'invalid2'])

    const result = await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })
    expect(result.warnings).toEqual(['fcm_one_token_invalid', 'fcm_no_token'])
    expect(txUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        fcmTokens: 'array_remove_mock',
        hasFcmToken: false,
      }),
    )
    expect(arrayRemoveSpy).toHaveBeenCalledWith('invalid1', 'invalid2')
  })

  it('retries once on transport failure', async () => {
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({ fcmTokens: ['token1'] }) })
    mockSendEachForMulticast
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce({
        responses: [{ success: true }],
      })

    const result = await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })
    expect(result.warnings).toEqual([])
    expect(mockSendEachForMulticast).toHaveBeenCalledTimes(2)
  })

  it('returns network error warning on retry failure', async () => {
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({ fcmTokens: ['token1'] }) })
    mockSendEachForMulticast
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockRejectedValueOnce(new Error('Network Error 2'))

    const result = await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })
    expect(result.warnings).toEqual(['fcm_network_error'])
    expect(mockSendEachForMulticast).toHaveBeenCalledTimes(2)
  })

  const answers = (...codes: (string | null)[]) => ({
    responses: codes.map((code) =>
      code ? { success: false, error: { code } } : { success: true },
    ),
  })

  it('tries only the phone that was not reached once more', async () => {
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({ fcmTokens: ['a', 'b'] }) })
    mockSendEachForMulticast
      .mockResolvedValueOnce(answers(null, 'messaging/server-unavailable'))
      .mockResolvedValueOnce(answers(null))

    const result = await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })
    expect(result.warnings).toEqual([])
    expect(mockSendEachForMulticast.mock.calls[1]?.[0]).toMatchObject({ tokens: ['b'] })
  })

  it('never says it was sent when no phone was reached', async () => {
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({ fcmTokens: ['a'] }) })
    mockSendEachForMulticast.mockResolvedValue(answers('messaging/internal-error'))

    const result = await sendFcmToResponder({ uid: 'r1', title: 'T', body: 'B' })
    expect(result.warnings).toEqual(['fcm_network_error'])
  })
})
