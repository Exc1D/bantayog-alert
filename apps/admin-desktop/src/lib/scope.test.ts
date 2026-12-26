import { describe, expect, it } from 'vitest'
import { scopeFrom } from './scope'

describe('scopeFrom', () => {
  it('knows the three kinds of admin', () => {
    expect(scopeFrom('u', { role: 'provincial_superadmin' })?.level).toBe('province')
    expect(scopeFrom('u', { role: 'municipal_admin', municipalityId: 'daet' })).toEqual({
      level: 'town',
      uid: 'u',
      townId: 'daet',
    })
    expect(scopeFrom('u', { role: 'agency_admin', agencyId: 'bfp' })).toMatchObject({
      level: 'agency',
      agencyId: 'bfp',
    })
  })

  it('lets nobody else in, nor an admin without a town or agency', () => {
    expect(scopeFrom('u', null)).toBeNull()
    expect(scopeFrom('u', { role: 'responder', municipalityId: 'daet' })).toBeNull()
    expect(scopeFrom('u', { role: 'municipal_admin' })).toBeNull()
    expect(scopeFrom('u', { role: 'agency_admin', municipalityId: 'daet' })).toBeNull()
  })
})
