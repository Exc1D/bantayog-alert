import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useAlerts } from './useAlerts.js'
import { setLanguage } from './useLanguage.js'

const sent = vi.hoisted(() => ({ tell: undefined as unknown as (alerts: unknown[]) => void }))
vi.mock('../services/firebase.js', () => ({ db: () => ({}), hasFirebaseConfig: () => true }))
vi.mock('../services/firebase-web/firestore.js', () => ({
  subscribeAlerts: (_: unknown, tell: typeof sent.tell) => {
    sent.tell = tell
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
