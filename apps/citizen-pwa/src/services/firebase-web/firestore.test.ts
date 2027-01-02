import { describe, expect, it, vi } from 'vitest'

const mockCollection = vi.hoisted(() => vi.fn())
const mockQuery = vi.hoisted(() => vi.fn())
const mockOrderBy = vi.hoisted(() => vi.fn())
const mockLimit = vi.hoisted(() => vi.fn())
const mockOnSnapshot = vi.hoisted(() => vi.fn())
const mockWhere = vi.hoisted(() => vi.fn())

vi.mock('firebase/firestore', () => ({
  collection: mockCollection,
  query: mockQuery,
  orderBy: mockOrderBy,
  limit: mockLimit,
  where: mockWhere,
  onSnapshot: mockOnSnapshot,
  doc: vi.fn(),
  getFirestore: vi.fn(),
}))

import { subscribeAlerts } from './firestore'

describe('subscribeAlerts', () => {
  // fallow-ignore-next-line code-duplication
  it('orders by publishedAt and maps snapshot docs', () => {
    mockCollection.mockReturnValue({ _tag: 'collection' })
    mockOrderBy.mockReturnValue({ _tag: 'orderBy' })
    mockLimit.mockReturnValue({ _tag: 'limit' })
    mockWhere.mockReturnValue({ _tag: 'whereVisibility' })
    mockQuery.mockReturnValue({ _tag: 'query' })
    mockOnSnapshot.mockImplementation((_query, _options, onNext) => {
      onNext({
        metadata: { fromCache: false },
        docs: [
          {
            data: () => ({
              id: 'alert-1',
              title: 'Flood',
              body: 'Rise',
              severity: 'high',
              publishedAt: 1,
            }),
          },
        ],
      })
      return vi.fn()
    })

    const callback = vi.fn()
    subscribeAlerts({} as never, callback)

    expect(mockCollection).toHaveBeenCalledWith({}, 'alerts')
    expect(mockWhere).toHaveBeenCalledWith('visibility', '==', 'public')
    expect(mockOrderBy).toHaveBeenCalledWith('publishedAt', 'desc')
    // By time: newer warnings of other towns must not push an order to leave off the list.
    expect(mockWhere).toHaveBeenCalledWith('publishedAt', '>=', expect.any(Number))
    expect(mockLimit).toHaveBeenCalledWith(200)
    expect(mockQuery).toHaveBeenCalledWith(
      { _tag: 'collection' },
      { _tag: 'whereVisibility' },
      { _tag: 'whereVisibility' },
      { _tag: 'orderBy' },
      { _tag: 'limit' },
    )
    expect(callback).toHaveBeenCalledWith([
      {
        id: 'alert-1',
        title: 'Flood',
        kind: 'other',
        body: 'Rise',
        severity: 'high',
        publishedAt: 1,
        publishedBy: '',
        details: { barangays: [], sectors: [] },
      },
    ])
  })

  // fallow-ignore-next-line code-duplication
  it('maps backend-declared alert docs into citizen alert cards', () => {
    mockCollection.mockReturnValue({ _tag: 'collection' })
    mockOrderBy.mockReturnValue({ _tag: 'orderBy' })
    mockLimit.mockReturnValue({ _tag: 'limit' })
    mockWhere.mockReturnValue({ _tag: 'whereVisibility' })
    mockQuery.mockReturnValue({ _tag: 'query' })
    mockOnSnapshot.mockImplementation((_query, _options, onNext) => {
      onNext({
        metadata: { fromCache: false },
        docs: [
          {
            id: 'alert-doc-1',
            data: () => ({
              alertId: 'alert-1',
              hazardType: 'flood',
              message: '[TEST:run] Flood proof alert',
              declaredBy: 'admin-1',
              publishedAt: 1,
              affectedMunicipalityIds: ['daet'],
              affectedBarangayIds: ['Lag-on'],
              roadName: 'Vinzons Avenue',
              changedAt: 7,
              effectiveUntil: 99,
              endedAt: 99,
              endMessage: 'You can go home.',
            }),
          },
        ],
      })
      return vi.fn()
    })

    const callback = vi.fn()
    subscribeAlerts({} as never, callback)

    expect(callback).toHaveBeenCalledWith([
      {
        id: 'alert-1',
        title: '',
        kind: 'flood',
        body: '[TEST:run] Flood proof alert',
        severity: 'high',
        publishedAt: 1,
        publishedBy: 'admin-1',
        municipalityIds: ['daet'],
        endsAt: 99,
        changedAt: 7,
        details: {
          barangays: ['Lag-on'],
          sectors: [],
          road: 'Vinzons Avenue',
          endsAt: 99,
          changedAt: 7,
        },
        overNote: 'You can go home.',
      },
    ])
  })
})
