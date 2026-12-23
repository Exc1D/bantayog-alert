import { afterEach, describe, expect, it, vi } from 'vitest'
import { warmInstances } from '../warm-instances.js'

describe('warmInstances', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('keeps no idle instances on staging', () => {
    vi.stubEnv('GCLOUD_PROJECT', 'bantayogalert-stg')
    expect(warmInstances(1)).toBe(0)
    expect(warmInstances(3)).toBe(0)
  })

  it('keeps the requested instances warm on production', () => {
    vi.stubEnv('GCLOUD_PROJECT', 'bantayog-alert')
    expect(warmInstances(1)).toBe(1)
    expect(warmInstances(3)).toBe(3)
  })

  it('keeps instances warm when the project is unknown', () => {
    vi.stubEnv('GCLOUD_PROJECT', undefined)
    expect(warmInstances(3)).toBe(3)
  })
})
