import { renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

const { getDoc } = vi.hoisted(() => ({ getDoc: vi.fn() }))
vi.mock('../app/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  getDoc,
}))

import { useReporterContact } from './useReporterContact'

it.each([
  ['+639171234567', '+639171234567'],
  // Erased, or never given.
  [null, null],
  [undefined, null],
])('reads the number %s from report_private', async (contactPhone, phone) => {
  getDoc.mockResolvedValue({ data: () => ({ contactPhone }) })
  const { result } = renderHook(() => useReporterContact('r1'))
  expect(result.current.value).toBeUndefined()
  await waitFor(() => {
    expect(result.current.value).toBe(phone)
  })
  expect(getDoc).toHaveBeenCalledWith('report_private/r1')
})
