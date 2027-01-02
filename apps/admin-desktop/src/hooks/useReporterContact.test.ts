import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

type Next = (snapshot: object) => void
const line = vi.hoisted<{ path: string; next: Next; fail: (err: object) => void }>(() => ({
  path: '',
  next: () => undefined,
  fail: () => undefined,
}))
vi.mock('../app/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  onSnapshot: (path: string, _: object, next: Next, fail: (err: object) => void) => {
    Object.assign(line, { path, next, fail })
    return () => undefined
  },
}))

import { useReporterContact } from './useReporterContact'

const says = (data?: object, fromCache = false) => {
  act(() => {
    line.next({ data: () => data, exists: () => data !== undefined, metadata: { fromCache } })
  })
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

it.each([
  ['+639171234567', '+639171234567'],
  // Erased, or never given.
  [null, null],
  [undefined, null],
])('reads the number %s from report_private', (contactPhone, phone) => {
  const { result } = renderHook(() => useReporterContact('r1'))
  expect(line.path).toBe('report_private/r1')
  expect(result.current.value).toBeUndefined()
  says({ contactPhone })
  expect(result.current.value).toBe(phone)
})

it('shows the right number as soon as a colleague has corrected it', () => {
  const { result } = renderHook(() => useReporterContact('r1'))
  says(undefined, true)
  // An empty memory is not "they gave no number".
  expect(result.current.value).toBeUndefined()
  says({ contactPhone: '+639171234567' })
  says({ contactPhone: '+639179999999' })
  expect(result.current.value).toBe('+639179999999')
})

it('knows the number before, so that it can be put back', () => {
  const { result } = renderHook(() => useReporterContact('r1'))
  says({ contactPhone: null, phonesBefore: ['+639171234567'] })
  expect(result.current).toMatchObject({ value: null, before: ['+639171234567'] })
  says({ contactPhone: null, phonesBefore: null })
  expect(result.current.before).toEqual([])
})

it('says when this account may not read it', () => {
  const { result } = renderHook(() => useReporterContact('r1'))
  act(() => {
    line.fail({ code: 'permission-denied' })
  })
  expect(result.current).toMatchObject({ value: undefined, refused: true })
})
