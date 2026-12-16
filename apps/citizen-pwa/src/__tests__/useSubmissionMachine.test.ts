import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { Draft } from '../services/draft-store'
import { buildSubmitInput, type SendOutcome } from '../services/outbox'

const { sendDraft, online } = vi.hoisted(() => ({
  sendDraft: vi.fn<(id: string) => Promise<SendOutcome>>(),
  online: { value: true },
}))

vi.mock('../services/citizen-outbox', () => ({ citizenOutbox: { sendDraft } }))
vi.mock('../hooks/useOnlineStatus', () => ({
  useOnlineStatus: () => ({ isOnline: online.value, navigatorOnline: online.value }),
}))

import { useSubmissionMachine, MAX_RETRIES } from '../hooks/useSubmissionMachine'

function makeDraft(overrides: Partial<Draft> = {}): Draft {
  const now = Date.now()
  return {
    id: 'draft-1',
    reportType: 'flood',
    barangay: 'San Jose',
    description: 'Water rising',
    severity: 'high',
    clientDraftRef: 'client-ref-1',
    publicRef: 'abc123de',
    secretHash: 'a'.repeat(64),
    correlationId: '11111111-1111-4111-8111-111111111111',
    idempotencyKey: 'key-1',
    syncState: 'local_only',
    retryCount: 0,
    clientCreatedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function renderMachine(draft = makeDraft()) {
  const onSuccess = vi.fn()
  const onTerminal = vi.fn()
  const hook = renderHook(() => useSubmissionMachine({ draft, onSuccess, onTerminal }))
  return { ...hook, onSuccess, onTerminal }
}

beforeEach(() => {
  sendDraft.mockReset()
  online.value = true
})

describe('useSubmissionMachine', () => {
  it('starts terminal when the draft already exhausted its retries', () => {
    const { result } = renderMachine(makeDraft({ retryCount: MAX_RETRIES }))
    expect(result.current.state).toBe('failed_terminal')
  })

  it('confirms and reports the publicRef when the outbox sends', async () => {
    sendDraft.mockResolvedValue({ kind: 'sent', publicRef: 'abc123de' })
    const { result, onSuccess } = renderMachine()

    await act(() => result.current.submit())

    expect(result.current.state).toBe('server_confirmed')
    expect(onSuccess).toHaveBeenCalledWith('abc123de')
  })

  it('queues (not fails) on a network problem, then retries automatically', async () => {
    vi.useFakeTimers()
    try {
      sendDraft
        .mockResolvedValueOnce({ kind: 'transient' })
        .mockResolvedValueOnce({ kind: 'sent', publicRef: 'abc123de' })
      const { result } = renderMachine()

      await act(() => result.current.submit())
      expect(result.current.state).toBe('queued')

      await act(() => vi.advanceTimersByTimeAsync(2_000))
      expect(result.current.state).toBe('server_confirmed')
    } finally {
      vi.useRealTimers()
    }
  })

  it('queues immediately without a request when known offline', async () => {
    online.value = false
    const { result } = renderMachine()

    await act(() => result.current.submit())

    expect(result.current.state).toBe('queued')
    expect(sendDraft).not.toHaveBeenCalled()
  })

  it('goes terminal once the server rejects MAX_RETRIES times', async () => {
    sendDraft.mockResolvedValue({ kind: 'rejected', retryCount: MAX_RETRIES })
    const { result, onTerminal } = renderMachine()

    await act(() => result.current.submit())

    expect(result.current.state).toBe('failed_terminal')
    expect(onTerminal).toHaveBeenCalled()
  })

  it('retryNow sends without waiting for the backoff timer', async () => {
    sendDraft
      .mockResolvedValueOnce({ kind: 'transient' })
      .mockResolvedValueOnce({ kind: 'sent', publicRef: 'abc123de' })
    const { result } = renderMachine()
    await act(() => result.current.submit())

    await act(async () => {
      result.current.retryNow()
      await Promise.resolve()
    })

    expect(result.current.state).toBe('server_confirmed')
  })
})

describe('buildSubmitInput', () => {
  it('maps every draft field the callable accepts', () => {
    const draft = makeDraft({
      location: { lat: 14.1, lng: 122.9 },
      municipalityId: 'daet',
      barangayId: 'bagasbas',
      nearestLandmark: 'Bridge',
      uploadedMediaId: 'upload-1',
      secret: 'NEVER-SENT',
      triage: {
        peopleInjured: true,
        peopleTrapped: false,
        locationConfidence: 'approximate',
        urgencyReason: '  Water is moving fast.  ',
      },
      contact: { phone: '+639123456789', smsConsent: true },
    })

    expect(buildSubmitInput(draft)).toEqual({
      clientCreatedAt: draft.clientCreatedAt,
      idempotencyKey: 'key-1',
      publicRef: 'abc123de',
      secretHash: 'a'.repeat(64),
      correlationId: '11111111-1111-4111-8111-111111111111',
      payload: {
        reportType: 'flood',
        description: 'Water rising',
        severity: 'high',
        source: 'web',
        clientDraftRef: 'client-ref-1',
        publicLocation: { lat: 14.1, lng: 122.9 },
        municipalityId: 'daet',
        barangayId: 'bagasbas',
        nearestLandmark: 'Bridge',
        pendingMediaIds: ['upload-1'],
        triage: {
          peopleInjured: true,
          peopleTrapped: false,
          locationConfidence: 'approximate',
          urgencyReason: 'Water is moving fast.',
        },
        contact: { phone: '+639123456789', smsConsent: true },
      },
    })
  })

  it('sends the rescue details and drops a malformed one instead of getting the report rejected', () => {
    const draft = makeDraft({
      triage: {
        peopleInjured: false,
        peopleTrapped: true,
        locationConfidence: 'exact',
        peopleNeedingHelp: 0,
        vulnerableGroups: ['older_adult', 'older_adult'],
        peoplePosition: 'roof',
        reporterOnScene: false,
      },
    })

    expect(buildSubmitInput(draft).payload.triage).toEqual({
      peopleInjured: false,
      peopleTrapped: true,
      locationConfidence: 'exact',
      vulnerableGroups: ['older_adult'],
      peoplePosition: 'roof',
      reporterOnScene: false,
    })
  })
})
