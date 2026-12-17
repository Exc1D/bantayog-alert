import { describe, it, expect } from 'vitest'
import { authErrorKey } from './auth-error-key'

function firebaseError(code: string): Error {
  return Object.assign(new Error(`Firebase: Error (${code}).`), { code })
}

describe('authErrorKey', () => {
  it('names the problem for a known Firebase auth code', () => {
    expect(
      authErrorKey(firebaseError('auth/invalid-verification-code'), 'authError.unexpected'),
    ).toBe('authError.invalidCode')
    expect(
      authErrorKey(firebaseError('auth/credential-already-in-use'), 'authError.unexpected'),
    ).toBe('authError.numberInUse')
  })

  it('falls back to a generic sign-in message for other auth codes', () => {
    expect(authErrorKey(firebaseError('auth/some-new-code'), 'authError.unexpected')).toBe(
      'authError.generic',
    )
  })

  it('uses the caller fallback for anything that is not an auth error', () => {
    expect(authErrorKey(new Error('boom'), 'register.failed')).toBe('register.failed')
    expect(authErrorKey('nope', 'register.failed')).toBe('register.failed')
  })
})
