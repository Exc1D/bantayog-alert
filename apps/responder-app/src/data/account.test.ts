import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const auth = vi.hoisted(() => ({
  now: {
    user: null as { uid: string } | null,
    claims: null as Record<string, unknown> | null,
    loading: false,
    refreshClaims: vi.fn(() => Promise.resolve()),
  },
}))
vi.mock('@bantayog/shared-ui', () => ({ useAuth: () => auth.now }))
const factors = vi.hoisted(() => ({ now: ['totp'] }))
vi.mock('firebase/auth', () => ({ multiFactor: () => ({ enrolledFactors: factors.now }) }))
vi.stubEnv('VITE_USE_EMULATOR', 'false')
const { useAccount } = await import('./account')

// Exactly what the server gives: it never says that the second step is there.
const OK = { role: 'responder', mfaEnrolled: false }
function open(now: Partial<typeof auth.now>) {
  Object.assign(auth.now, { user: null, claims: null, loading: false }, now)
  return renderHook(() => useAccount()).result.current
}
const user = { uid: 'r1' }

beforeEach(() => {
  localStorage.clear()
  auth.now.refreshClaims.mockClear()
})

describe('who may use this phone', () => {
  it('lets a checked responder in, and nobody else', () => {
    expect(open({ user, claims: OK })).toEqual({ state: 'in', uid: 'r1' })
    expect(open({ user, claims: { role: 'citizen' } }).state).toBe('not_a_responder')
    expect(open({}).state).toBe('out')
  })

  it('asks for the second step once, and lets them in after it', () => {
    factors.now = []
    expect(open({ user, claims: OK }).state).toBe('needs_second_step')
    factors.now = ['totp']
    expect(open({ user, claims: OK }).state).toBe('in')
  })

  it('does not lock somebody out who was in before when the signal drops', () => {
    open({ user, claims: OK })
    expect(open({ user })).toEqual({ state: 'in', uid: 'r1' })
    expect(open({ loading: true })).toEqual({ state: 'in', uid: 'r1' })
  })

  it('never sends anybody to the second step because the signal dropped', () => {
    expect(open({ user }).state).toBe('cannot_check')
  })

  it('does not let the next person in as the one before', () => {
    open({ user, claims: OK })
    expect(open({ user: { uid: 'r2' } }).state).toBe('cannot_check')
  })

  it('forgets who was in after sign-out, or when the role is gone', () => {
    open({ user, claims: OK })
    open({})
    expect(open({ loading: true }).state).toBe('checking')
    open({ user, claims: OK })
    open({ user, claims: { role: 'citizen' } })
    expect(open({ user }).state).toBe('cannot_check')
  })

  it('asks again as soon as there is a line', () => {
    open({ user })
    window.dispatchEvent(new Event('online'))
    expect(auth.now.refreshClaims).toHaveBeenCalledTimes(1)
  })
})
