import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AlertDoc } from '@bantayog/shared-types'

const mockSubscribe = vi.hoisted(() => vi.fn())
vi.mock('../services/firebase-web/firestore.js', () => ({ subscribeAlerts: mockSubscribe }))
vi.mock('../services/firebase.js', () => ({ db: vi.fn(), hasFirebaseConfig: () => true }))

import { useAlerts } from './useAlerts.js'

const alert: AlertDoc = {
  id: 'a1',
  title: 'Flood Alert',
  body: 'Move to higher ground',
  severity: 'high',
  publishedAt: 1,
  publishedBy: 'ops',
}

describe('useAlerts', () => {
  let next: (docs: AlertDoc[]) => void
  let fail: (error: Error) => void

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockSubscribe.mockImplementation((_db, onNext: typeof next, onError: typeof fail) => {
      next = onNext
      fail = onError
      return vi.fn()
    })
  })

  it('keeps the last known alerts when the connection drops, and clears the error on return', () => {
    const { result } = renderHook(() => useAlerts())
    act(() => {
      next([alert])
    })
    act(() => {
      fail(new Error('offline'))
    })
    expect(result.current.alerts).toEqual([alert])
    expect(result.current.error).toBeInstanceOf(Error)

    act(() => {
      next([alert])
    })
    expect(result.current.error).toBeNull()
  })
})
