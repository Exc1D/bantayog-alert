import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const { getDoc } = vi.hoisted(() => ({ getDoc: vi.fn() }))
vi.mock('../app/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  getDoc,
}))

import { useReporterContact } from './useReporterContact'

beforeEach(() => {
  getDoc.mockReset()
})

describe('useReporterContact', () => {
  it('loads the reporter callback number from report_private', async () => {
    getDoc.mockResolvedValue({ data: () => ({ contactPhone: '+639171234567' }) })

    const { result } = renderHook(() => useReporterContact('r1'))

    await waitFor(() => {
      expect(result.current).toBe('+639171234567')
    })
    expect(getDoc).toHaveBeenCalledWith('report_private/r1')
  })

  it('stays null when the number was erased or never given', async () => {
    getDoc.mockResolvedValue({ data: () => ({ contactPhone: null }) })

    const { result } = renderHook(() => useReporterContact('r1'))

    await waitFor(() => {
      expect(getDoc).toHaveBeenCalled()
    })
    expect(result.current).toBeNull()
  })

  it('does not read anything without a selected report', () => {
    const { result } = renderHook(() => useReporterContact(undefined))
    expect(result.current).toBeUndefined()
    expect(getDoc).not.toHaveBeenCalled()
  })

  it('shows nothing (not "no number") when the read is denied', async () => {
    getDoc.mockRejectedValue(new Error('permission-denied'))

    const { result } = renderHook(() => useReporterContact('r1'))

    await waitFor(() => {
      expect(getDoc).toHaveBeenCalled()
    })
    expect(result.current).toBeUndefined()
  })
})
