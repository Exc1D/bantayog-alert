import { describe, it, expect } from 'vitest'
import {
  getAdminCallableCorsOrigins,
  getCitizenCallableCorsOrigins,
  getResponderCallableCorsOrigins,
} from '../callable-config.js'

describe('getAdminCallableCorsOrigins', () => {
  it('includes localhost dev origin when FUNCTIONS_EMULATOR=true', () => {
    const prev = process.env.FUNCTIONS_EMULATOR
    process.env.FUNCTIONS_EMULATOR = 'true'
    const origins = getAdminCallableCorsOrigins()
    expect(origins).toContain('http://localhost:5175')
    expect(origins).toContain('https://bantayogalert-stg.web.app')
    expect(origins).toContain('https://bantayog-alert.web.app')
    process.env.FUNCTIONS_EMULATOR = prev
  })

  it('excludes localhost in production mode', () => {
    const prevEmulator = process.env.FUNCTIONS_EMULATOR
    const prevNodeEnv = process.env.NODE_ENV
    process.env.FUNCTIONS_EMULATOR = 'false'
    process.env.NODE_ENV = 'production'
    const origins = getAdminCallableCorsOrigins()
    expect(origins).not.toContain('http://localhost:5175')
    expect(origins).toContain('https://bantayogalert-stg.web.app')
    expect(origins).toContain('https://bantayog-alert.web.app')
    expect(origins.length).toBe(2)
    process.env.FUNCTIONS_EMULATOR = prevEmulator
    process.env.NODE_ENV = prevNodeEnv
  })

  it('includes staging origin', () => {
    const origins = getAdminCallableCorsOrigins()
    expect(origins).toContain('https://bantayogalert-stg.web.app')
  })

  it('includes production origin', () => {
    const origins = getAdminCallableCorsOrigins()
    expect(origins).toContain('https://bantayog-alert.web.app')
  })
})

describe('getCitizenCallableCorsOrigins', () => {
  it('includes localhost dev origin when FUNCTIONS_EMULATOR=true', () => {
    const prev = process.env.FUNCTIONS_EMULATOR
    process.env.FUNCTIONS_EMULATOR = 'true'
    const origins = getCitizenCallableCorsOrigins()
    expect(origins).toContain('http://localhost:5173')
    process.env.FUNCTIONS_EMULATOR = prev
  })

  it('excludes localhost in production mode', () => {
    const prevEmulator = process.env.FUNCTIONS_EMULATOR
    const prevNodeEnv = process.env.NODE_ENV
    process.env.FUNCTIONS_EMULATOR = 'false'
    process.env.NODE_ENV = 'production'
    const origins = getCitizenCallableCorsOrigins()
    expect(origins).not.toContain('http://localhost:5173')
    expect(origins).toContain('https://bantayogalert-stg-citizen.web.app')
    expect(origins).toContain('https://bantayog-citizen.web.app')
    process.env.FUNCTIONS_EMULATOR = prevEmulator
    process.env.NODE_ENV = prevNodeEnv
  })
})

describe('getResponderCallableCorsOrigins', () => {
  it('includes localhost dev origin when FUNCTIONS_EMULATOR=true', () => {
    const prev = process.env.FUNCTIONS_EMULATOR
    process.env.FUNCTIONS_EMULATOR = 'true'
    const origins = getResponderCallableCorsOrigins()
    expect(origins).toContain('http://localhost:5174')
    process.env.FUNCTIONS_EMULATOR = prev
  })

  it('excludes localhost in production mode', () => {
    const prevEmulator = process.env.FUNCTIONS_EMULATOR
    const prevNodeEnv = process.env.NODE_ENV
    process.env.FUNCTIONS_EMULATOR = 'false'
    process.env.NODE_ENV = 'production'
    const origins = getResponderCallableCorsOrigins()
    expect(origins).not.toContain('http://localhost:5174')
    expect(origins).toContain('https://bantayogalert-stg-responder.web.app')
    process.env.FUNCTIONS_EMULATOR = prevEmulator
    process.env.NODE_ENV = prevNodeEnv
  })
})

describe('retired staging origins', () => {
  // Hosting site names are global, so a name we gave up can be claimed by anyone.
  it('are not trusted by any app', () => {
    const origins = [
      ...getAdminCallableCorsOrigins(),
      ...getCitizenCallableCorsOrigins(),
      ...getResponderCallableCorsOrigins(),
    ]
    for (const retired of [
      'https://bantayog-alert-staging.web.app',
      'https://bantayogalert-staging.web.app',
      'https://bantayog-citizen-staging.web.app',
      'https://bantayogalert-citizen-stg.web.app',
      'https://bantayog-responder-staging.web.app',
      'https://bantayogalert-responder-stg.web.app',
    ]) {
      expect(origins).not.toContain(retired)
    }
  })
})
