import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const { mockHasFirebaseConfig } = vi.hoisted(() => ({
  mockHasFirebaseConfig: vi.fn().mockReturnValue(true),
}))

vi.mock('../services/firebase.js', () => ({
  db: vi.fn().mockReturnValue({}),
  hasFirebaseConfig: mockHasFirebaseConfig,
}))

const { mockOnSnapshot } = vi.hoisted(() => ({
  mockOnSnapshot: vi.fn(),
}))

const { mockGetDownloadURL } = vi.hoisted(() => ({
  mockGetDownloadURL: vi.fn(),
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn().mockReturnValue('col'),
  query: vi.fn().mockReturnValue('q'),
  where: vi.fn().mockReturnValue('w'),
  orderBy: vi.fn().mockReturnValue('ob'),
  limit: vi.fn().mockReturnValue('lim'),
  onSnapshot: mockOnSnapshot,
}))

vi.mock('firebase/storage', () => ({
  getStorage: vi.fn().mockReturnValue({}),
  ref: vi.fn((_storage, mediaRef) => mediaRef),
  getDownloadURL: mockGetDownloadURL,
}))

import { usePublicIncidents } from './usePublicIncidents.js'
import type { Filters } from '../components/MapTab/types.js'

function makeSnap(docs: object[], fromCache = false) {
  return {
    empty: docs.length === 0,
    metadata: { fromCache },
    docs: docs.map((d, i) => ({
      id: 'id-' + String(i),
      data: () => d,
    })),
  }
}

const defaultFilters: Filters = { municipality: '' }

beforeEach(() => {
  mockHasFirebaseConfig.mockReset().mockReturnValue(true)
  mockOnSnapshot.mockReset().mockReturnValue(() => {
    return void 0
  })
  mockGetDownloadURL.mockReset()
})

describe('usePublicIncidents', () => {
  it('says the list is incomplete when it hit the cap', async () => {
    const doc = {
      reportType: 'flood',
      severity: 'high',
      status: 'verified',
      barangayId: 'brgy-1',
      municipalityLabel: 'Basud',
      publicLocation: { lat: 14.1, lng: 122.9 },
      submittedAt: 1000,
    }
    let emit!: (snap: object) => void
    mockOnSnapshot.mockImplementation(
      (_q: unknown, _options: unknown, onNext: (snap: object) => void) => {
        emit = onNext
        return vi.fn()
      },
    )
    const { result } = renderHook(() => usePublicIncidents({ municipality: 'Daet' }))

    emit(makeSnap(Array.from({ length: 99 }, () => doc)))
    await waitFor(() => {
      expect(result.current.isComplete).toBe(true)
    })
    emit(makeSnap(Array.from({ length: 100 }, () => doc)))
    await waitFor(() => {
      expect(result.current.isComplete).toBe(false)
    })
  })

  it('starts in loading state', () => {
    mockOnSnapshot.mockReturnValue(() => {
      return void 0
    })
    const { result } = renderHook(() => usePublicIncidents(defaultFilters))
    expect(result.current.loading).toBe(true)
    expect(result.current.incidents).toEqual([])
  })

  it('returns incidents from Firestore snapshot', () => {
    const doc = {
      reportType: 'flood',
      severity: 'high',
      status: 'verified',
      barangayId: 'brgy-1',
      municipalityLabel: 'Daet',
      publicLocation: { lat: 14.1, lng: 122.9 },
      submittedAt: 1000,
    }
    mockOnSnapshot.mockImplementation(
      (_q: unknown, _options: unknown, onNext: (snap: object) => void) => {
        onNext(makeSnap([doc]))
        return () => {
          return void 0
        }
      },
    )
    const { result } = renderHook(() => usePublicIncidents(defaultFilters))
    expect(result.current.loading).toBe(false)
    expect(result.current.incidents).toHaveLength(1)
    expect(result.current.incidents[0]!.reportType).toBe('flood')
    expect(result.current.incidents[0]!.id).toBe('id-0')
  })

  it('filters by municipality when set', () => {
    const docs = [
      {
        reportType: 'flood',
        severity: 'high',
        status: 'verified',
        barangayId: 'b',
        municipalityLabel: 'Daet',
        publicLocation: { lat: 14, lng: 122 },
        submittedAt: 1000,
      },
      {
        reportType: 'fire',
        severity: 'low',
        status: 'verified',
        barangayId: 'b',
        municipalityLabel: 'Basud',
        publicLocation: { lat: 14, lng: 122 },
        submittedAt: 900,
      },
    ]
    mockOnSnapshot.mockImplementation(
      (_q: unknown, _options: unknown, onNext: (snap: object) => void) => {
        onNext(makeSnap(docs))
        return () => {
          return void 0
        }
      },
    )
    const filters: Filters = { municipality: 'Daet' }
    const { result } = renderHook(() => usePublicIncidents(filters))
    expect(result.current.incidents).toHaveLength(1)
    expect(result.current.incidents[0]!.reportType).toBe('flood')
  })

  it('ignores stale snapshot results after a newer snapshot resolves', async () => {
    let resolveFirst!: (value: string) => void
    let resolveSecond!: (value: string) => void
    let onNext: (snap: ReturnType<typeof makeSnap>) => void = () => undefined

    mockGetDownloadURL.mockImplementation((mediaRef: string) => {
      if (mediaRef === 'first-media') {
        return new Promise<string>((resolve) => {
          resolveFirst = resolve
        })
      }
      if (mediaRef === 'second-media') {
        return new Promise<string>((resolve) => {
          resolveSecond = resolve
        })
      }
      return Promise.resolve('unexpected-media')
    })

    mockOnSnapshot.mockImplementation(
      (_q: unknown, _options: unknown, next: (snap: object) => void) => {
        onNext = next
        return () => {
          return void 0
        }
      },
    )

    const baseDoc = {
      reportType: 'flood',
      severity: 'high',
      status: 'verified',
      barangayId: 'b',
      municipalityLabel: 'Daet',
      publicLocation: { lat: 14, lng: 122 },
      submittedAt: 1000,
    }
    const { result } = renderHook(() => usePublicIncidents(defaultFilters))

    onNext(makeSnap([{ ...baseDoc, featuredMediaIds: ['first-media'] }]))
    onNext(makeSnap([{ ...baseDoc, featuredMediaIds: ['second-media'] }]))

    resolveSecond('https://second.example/media.jpg')
    await waitFor(() => {
      expect(result.current.incidents[0]!.featuredMediaUrls?.[0]).toBe(
        'https://second.example/media.jpg',
      )
    })

    resolveFirst('https://first.example/media.jpg')
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(result.current.incidents[0]!.featuredMediaUrls?.[0]).toBe(
      'https://second.example/media.jpg',
    )
  })

  it('sets error when onSnapshot calls onError', () => {
    const fakeErr = new Error('permission denied')
    mockOnSnapshot.mockImplementation(
      (_q: unknown, _options: unknown, _onNext: unknown, onErr: (err: Error) => void) => {
        onErr(fakeErr)
        return () => {
          return void 0
        }
      },
    )
    const { result } = renderHook(() => usePublicIncidents(defaultFilters))
    expect(result.current.error).toBe(fakeErr)
    expect(result.current.loading).toBe(false)
  })

  it('clears stale error after a successful resubscribe', async () => {
    const fakeErr = new Error('permission denied')
    mockOnSnapshot
      .mockImplementationOnce(
        (_q: unknown, _options: unknown, _onNext: unknown, onErr: (err: Error) => void) => {
          onErr(fakeErr)
          return () => {
            return void 0
          }
        },
      )
      .mockImplementationOnce((_q: unknown, _options: unknown, onNext: (snap: object) => void) => {
        onNext(
          makeSnap([
            {
              reportType: 'flood',
              severity: 'high',
              status: 'verified',
              barangayId: 'brgy-1',
              municipalityLabel: 'Daet',
              publicLocation: { lat: 14.1, lng: 122.9 },
              submittedAt: 1000,
            },
          ]),
        )
        return () => {
          return void 0
        }
      })

    const { result, rerender } = renderHook(
      ({ filters }: { filters: Filters }) => usePublicIncidents(filters),
      { initialProps: { filters: defaultFilters } },
    )

    await waitFor(() => {
      expect(result.current.error).toBe(fakeErr)
    })

    rerender({ filters: { municipality: 'Daet' } })

    await waitFor(() => {
      expect(result.current.error).toBeNull()
    })
  })

  it('reports a problem, not an all-clear, when only the offline phone answered', async () => {
    mockOnSnapshot.mockImplementation(
      (_q: unknown, _options: unknown, onNext: (snap: object) => void) => {
        onNext(makeSnap([], true))
        return () => {
          return void 0
        }
      },
    )
    const { result } = renderHook(() => usePublicIncidents(defaultFilters))
    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })
    expect(result.current.error).toBeInstanceOf(Error)
  })

  it('falls back to empty data when firebase is not configured', async () => {
    mockHasFirebaseConfig.mockReturnValue(false)
    const { result } = renderHook(() => usePublicIncidents(defaultFilters))
    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })
    expect(result.current.incidents).toEqual([])
    expect(mockOnSnapshot).not.toHaveBeenCalled()
  })
})
