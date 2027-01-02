import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const { mockLoadReports, mockRequestLookup } = vi.hoisted(() => ({
  mockLoadReports: vi.fn(),
  mockRequestLookup: vi.fn(),
}))

vi.mock('../services/localForageReports.js', () => ({ loadReports: mockLoadReports }))
vi.mock('firebase/functions', () => ({ httpsCallable: () => mockRequestLookup }))
vi.mock('../services/firebase.js', () => ({ fns: () => ({}), hasFirebaseConfig: () => true }))

import { useReportHistory } from './useReportHistory.js'

const stored = { publicRef: 'ABC123DE', secret: 's3cret' }

beforeEach(() => {
  localStorage.clear()
  mockLoadReports.mockReset().mockResolvedValue([stored])
  mockRequestLookup.mockReset()
})

describe('useReportHistory', () => {
  it('fetches when each status was reached, keeping only well-formed entries', async () => {
    mockRequestLookup.mockResolvedValue({
      data: {
        status: 'assigned',
        history: [
          { status: 'awaiting_verify', at: 2000 },
          { status: 7 },
          { status: 'assigned', at: 3000 },
        ],
      },
    })

    const { result } = renderHook(() => useReportHistory('ABC123DE', 'assigned'))

    await waitFor(() => {
      expect(result.current.history).toEqual([
        { status: 'awaiting_verify', at: 2000 },
        { status: 'assigned', at: 3000 },
      ])
    })
    expect(mockRequestLookup).toHaveBeenCalledWith({
      publicRef: 'ABC123DE',
      secret: 's3cret',
      includeHistory: true,
    })
  })

  it('asks again when the status changes, so a new step gets its time', async () => {
    mockRequestLookup.mockResolvedValue({ data: { history: [] } })
    const { rerender } = renderHook(({ status }) => useReportHistory('ABC123DE', status), {
      initialProps: { status: 'verified' },
    })
    await waitFor(() => {
      expect(mockRequestLookup).toHaveBeenCalledTimes(1)
    })

    rerender({ status: 'assigned' })

    await waitFor(() => {
      expect(mockRequestLookup).toHaveBeenCalledTimes(2)
    })
  })

  it('does not ask the server before there is a status with history', () => {
    renderHook(() => useReportHistory('ABC123DE', undefined))
    renderHook(() => useReportHistory('ABC123DE', 'draft_inbox'))
    expect(mockLoadReports).not.toHaveBeenCalled()
  })

  it('returns no history (not an error) when the lookup fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    mockRequestLookup.mockRejectedValue(new Error('unavailable'))

    const { result } = renderHook(() => useReportHistory('ABC123DE', 'verified'))

    await waitFor(() => {
      expect(warn).toHaveBeenCalled()
    })
    expect(result.current.history).toEqual([])
    warn.mockRestore()
  })

  it('shows what this phone has when there is no internet, and asks again when it is back', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const ask = { id: 'q', from: 'office', words: 'Is anybody hurt?', at: 5, kind: 'yes_no' }
    mockRequestLookup.mockResolvedValue({ data: { history: [], talk: [ask] } })
    const first = renderHook(() => useReportHistory('ABC123DE', 'verified'))
    await waitFor(() => {
      expect(first.result.current.talk).toHaveLength(1)
    })
    act(() => {
      first.result.current.add({ id: 'm', from: 'citizen', words: 'Yes', at: 6, kind: 'words' })
    })
    first.unmount()

    mockRequestLookup.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useReportHistory('ABC123DE', 'verified'))
    expect(result.current.talk.map(({ words }) => words)).toEqual(['Is anybody hurt?', 'Yes'])
    await waitFor(() => {
      expect(result.current.hasFailed).toBe(true)
    })

    mockRequestLookup.mockResolvedValue({ data: { history: [], talk: [ask], officeSeenAt: 9 } })
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => {
      expect(result.current.officeSeenAt).toBe(9)
    })
    // What was written here is never dropped by an answer that is older.
    expect(result.current.talk).toHaveLength(2)
    expect(result.current.hasFailed).toBe(false)

    // The server could not read the words. That is not the same as none.
    mockRequestLookup.mockResolvedValue({ data: { history: [] } })
    act(() => {
      result.current.retry()
    })
    await waitFor(() => {
      expect(result.current.hasFailed).toBe(true)
    })
    expect(result.current.talk).toHaveLength(2)
    warn.mockRestore()
  })
})
