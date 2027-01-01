import { expect, it, vi } from 'vitest'
import { recall, remember } from '../lib/remember'

vi.mock('../app/firebase', () => ({ db: {} }))
const { forgetCallers } = await import('./useCaller')

it('keeps nothing about the callers of jobs that are over', () => {
  remember('caller:a', { phone: '0917' })
  remember('caller:b', { phone: '0918' })
  remember('language', 'en')
  forgetCallers(['b'])
  expect([recall('caller:a'), recall('caller:b')]).toEqual([null, { phone: '0918' }])
  forgetCallers()
  expect(recall('caller:b')).toBeNull()
  expect(recall('language')).toBe('en')
})
