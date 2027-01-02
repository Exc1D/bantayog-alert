import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useAlerts } from './useAlerts.js'
import { setHomeBarangay } from './useHomeBarangay.js'
import { setHomeTown } from './useHomeTown.js'
import { setLanguage } from './useLanguage.js'
import { useTownWatch } from './useTownWatch.js'

const sent = vi.hoisted(() => ({
  tell: undefined as unknown as (alerts: unknown[]) => void,
  fail: undefined as unknown as (error: Error) => void,
  asked: 0,
}))
vi.mock('../services/firebase.js', () => ({ db: () => ({}), hasFirebaseConfig: () => true }))
vi.mock('../services/firebase-web/firestore.js', () => ({
  subscribeAlerts: (_: unknown, tell: typeof sent.tell, fail: typeof sent.fail) => {
    Object.assign(sent, { tell, fail, asked: sent.asked + 1 })
    return () => undefined
  },
}))

it('calls a warning by its name in the language of the phone', () => {
  const alert = {
    details: { barangays: [], sectors: [] },
    ...{ id: 'a', title: '', body: 'Go to the gym', severity: 'critical' },
    ...{ publishedAt: 1, publishedBy: '' },
  }
  const { result } = renderHook(() => useAlerts())
  act(() => {
    sent.tell([
      { ...alert, kind: 'evacuation_order' },
      { ...alert, id: 'b', title: 'Signal No. 3' },
    ])
  })
  const titles = () => result.current.alerts.map(({ title }) => title)
  expect(titles()).toEqual(['Evacuation order. Leave now', 'Signal No. 3'])
  act(() => {
    setLanguage('fil')
  })
  expect(titles()).toEqual(['Utos na lumikas. Umalis na', 'Signal No. 3'])
  act(() => {
    setLanguage('en')
  })
})

it('says for which barangays and until when, but no end time once it is over', () => {
  const alert = {
    ...{ id: 'a', title: '', body: 'Leave', severity: 'critical', publishedAt: 1, publishedBy: '' },
    details: { barangays: ['Lag-on'], sectors: [], endsAt: Date.parse('2027-01-03T18:00+08:00') },
  }
  const { result } = renderHook(() => useAlerts())
  act(() => {
    sent.tell([alert, { ...alert, id: 'b', overNote: 'Go home' }])
  })
  expect(result.current.alerts.map(({ title }) => title)).toEqual([
    'Official warning: only Lag-on',
    'Official warning: only Lag-on',
  ])
  expect(result.current.alerts.map(({ facts }) => facts)).toEqual([
    ['Until Sun, Jan 3, 6:00 PM'],
    [],
  ])
})

it('speaks to somebody whose barangay is named, and only in their own town', () => {
  setHomeTown('daet')
  setHomeBarangay('Barangay I')
  const alert = {
    ...{ title: '', body: '', severity: 'critical', publishedAt: 1, publishedBy: '' },
    ...{ kind: 'evacuation_order', details: { barangays: ['Barangay I'], sectors: [] } },
  }
  const { result } = renderHook(() => useAlerts())
  act(() => {
    sent.tell([
      { ...alert, id: 'a', municipalityIds: ['daet'] },
      { ...alert, id: 'b', municipalityIds: ['mercedes'] },
    ])
  })
  expect(result.current.alerts.map(({ title }) => title)).toEqual([
    'Evacuation order. Barangay I, this is for you: leave now',
    'Evacuation order. Only Barangay I: leave now',
  ])
})

it('asks the server once for the whole app, and the next screen knows at once', () => {
  sent.asked = 0
  const shell = renderHook(() => useAlerts())
  act(() => {
    sent.tell([])
  })
  const tab = renderHook(() => useAlerts())
  expect(sent.asked).toBe(1)
  expect(tab.result.current).toMatchObject({
    loading: false,
    checkedAt: expect.any(Number) as unknown,
  })
  act(() => {
    sent.fail(new Error('gone'))
  })
  expect(shell.result.current.error).toEqual(new Error('gone'))
  // What failed is asked again by the next screen that opens.
  renderHook(() => useAlerts())
  expect(sent.asked).toBe(2)
})

it('never takes "not heard yet" for a quiet day', () => {
  const { result } = renderHook(() => useTownWatch('daet'))
  expect(result.current.level).toBe('unknown')
  act(() => {
    sent.fail(new Error('no signal'))
  })
  expect(result.current.level).toBe('unknown')
  act(() => {
    sent.tell([])
  })
  expect(result.current.level).toBe('calm')
})
