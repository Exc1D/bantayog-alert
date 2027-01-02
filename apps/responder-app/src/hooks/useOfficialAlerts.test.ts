import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const mockOnSnapshot = vi.hoisted(() => vi.fn())
const mockQuery = vi.hoisted(() => vi.fn())
const mockWhere = vi.hoisted(() => vi.fn())
const mockOrderBy = vi.hoisted(() => vi.fn())
const mockLimit = vi.hoisted(() => vi.fn())
const mockCollection = vi.hoisted(() => vi.fn())
const mockDb = vi.hoisted(() => ({}))

vi.mock('../app/firebase', () => ({
  db: mockDb,
}))
vi.mock('firebase/firestore', () => ({
  collection: mockCollection,
  query: mockQuery,
  where: mockWhere,
  orderBy: mockOrderBy,
  limit: mockLimit,
  onSnapshot: mockOnSnapshot,
}))

const LIVE = { metadata: { fromCache: false } }

import { isOver, useOfficialAlerts } from './useOfficialAlerts'

it('knows that a warning is over when the office ended it or its time is up', () => {
  const warning = {
    ...{ id: 'a', message: '', hazardType: 'flood', affectedMunicipalityIds: [], declaredBy: '' },
    ...{ declaredAtMillis: 1, publishedAtMillis: 1 },
  }
  expect(isOver(warning, 100)).toBe(false)
  expect(isOver({ ...warning, endsAtMillis: 101 }, 100)).toBe(false)
  expect(isOver({ ...warning, endsAtMillis: 100 }, 100)).toBe(true)
  expect(isOver({ ...warning, overNote: '' }, 100)).toBe(true)
})

describe('useOfficialAlerts', () => {
  it('keeps what the office said when it ended a warning', async () => {
    const ended = { message: 'Flood', endedAt: 5, endMessage: 'Go home', effectiveUntil: 9 }
    mockOnSnapshot.mockImplementation((_q, _options, onNext) => {
      onNext({ ...LIVE, docs: [{ id: 'a', data: () => ended }] })
      return vi.fn()
    })
    const { result } = renderHook(() => useOfficialAlerts())
    await waitFor(() => {
      expect(result.current.alerts[0]).toMatchObject({ overNote: 'Go home', endsAtMillis: 9 })
    })
  })

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    mockCollection.mockReturnValue({ _tag: 'collection' })
    mockWhere.mockImplementation((...args) => ({ _tag: 'where', args }))
    mockOrderBy.mockImplementation((...args) => ({ _tag: 'orderBy', args }))
    mockLimit.mockImplementation((...args) => ({ _tag: 'limit', args }))
    mockQuery.mockImplementation((...parts) => ({ _tag: 'query', parts }))
  })

  it('subscribes to official alerts ordered by newest publish time', () => {
    mockOnSnapshot.mockReturnValue(vi.fn())

    renderHook(() => useOfficialAlerts())

    expect(mockCollection).toHaveBeenCalledWith(mockDb, 'alerts')
    expect(mockWhere).toHaveBeenCalledWith('visibility', '==', 'public')
    expect(mockOrderBy).toHaveBeenCalledWith('publishedAt', 'desc')
    expect(mockQuery).toHaveBeenCalledWith(
      { _tag: 'collection' },
      { _tag: 'where', args: ['visibility', '==', 'public'] },
      // By time: 20 newer warnings of other towns pushed an order to leave off the phone.
      { _tag: 'where', args: ['publishedAt', '>=', expect.any(Number)] },
      { _tag: 'orderBy', args: ['publishedAt', 'desc'] },
      { _tag: 'limit', args: [200] },
    )
  })

  it('reaches back further than an order to leave can hold', () => {
    mockOnSnapshot.mockReturnValue(vi.fn())
    renderHook(() => useOfficialAlerts())
    const since = mockWhere.mock.calls.find(([field]) => field === 'publishedAt')?.[2] as number
    const days = (Date.now() - since) / 86_400_000
    expect(days).toBeGreaterThan(14)
  })

  it('maps Firestore alert documents into official alert items', async () => {
    mockOnSnapshot.mockImplementation((_q, _options, onNext) => {
      onNext({
        ...LIVE,
        docs: [
          {
            id: 'alert-1',
            data: () => ({
              message: 'Signal no. 3 raised',
              hazardType: 'typhoon',
              affectedMunicipalityIds: ['daet', 'mercedes'],
              declaredAt: { toMillis: () => 1_700_000_000_000 },
              publishedAt: 1_700_000_060_000,
              declaredBy: 'admin-1',
            }),
          },
        ],
      })
      return vi.fn()
    })

    const { result } = renderHook(() => useOfficialAlerts())

    await waitFor(() => {
      expect(result.current.alerts).toHaveLength(1)
    })
    expect(result.current.alerts[0]).toEqual({
      id: 'alert-1',
      message: 'Signal no. 3 raised',
      hazardType: 'typhoon',
      affectedMunicipalityIds: ['daet', 'mercedes'],
      declaredAtMillis: 1_700_000_000_000,
      publishedAtMillis: 1_700_000_060_000,
      declaredBy: 'admin-1',
      details: { barangays: [], sectors: [] },
    })
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('keeps the last successful alerts visible when the listener errors', async () => {
    mockOnSnapshot.mockImplementation((_q, _options, onNext, onError) => {
      onNext({
        ...LIVE,
        docs: [
          {
            id: 'alert-1',
            data: () => ({
              message: 'Flood alert',
              hazardType: 'flood',
              affectedMunicipalityIds: ['daet'],
              declaredAt: 1000,
              publishedAt: 1000,
              declaredBy: 'admin-1',
            }),
          },
        ],
      })
      onError(new Error('permission_denied'))
      return vi.fn()
    })

    const { result } = renderHook(() => useOfficialAlerts())

    await waitFor(() => {
      expect(result.current.error).toBe('permission_denied')
    })
    expect(result.current.alerts).toHaveLength(1)
    expect(result.current.alerts[0]?.id).toBe('alert-1')
    expect(result.current.loading).toBe(false)
  })

  it('unsubscribes on unmount', () => {
    const unsubscribe = vi.fn()
    mockOnSnapshot.mockReturnValue(unsubscribe)

    const { unmount } = renderHook(() => useOfficialAlerts())
    unmount()

    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
