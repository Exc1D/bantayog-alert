import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// Always-on instances are billed around the clock even with no users. Loads the
// real entry point and reads the same options the Firebase CLI deploys.
describe('deployed functions', () => {
  beforeAll(() => {
    vi.stubEnv('GCLOUD_PROJECT', 'bantayog-alert')
    vi.stubEnv(
      'FIREBASE_CONFIG',
      JSON.stringify({
        projectId: 'bantayog-alert',
        storageBucket: 'bantayog-alert.firebasestorage.app',
        databaseURL: 'https://bantayog-alert-default-rtdb.firebaseio.com',
      }),
    )
  })

  afterAll(() => {
    vi.unstubAllEnvs()
  })

  it('keep no instances running while idle', async () => {
    const entryPoint: Record<string, unknown> = await import('../index.js')
    const endpoints = Object.entries(entryPoint).flatMap(([name, value]) => {
      const endpoint = (value as { __endpoint?: { minInstances?: unknown } }).__endpoint
      return endpoint ? [{ name, minInstances: endpoint.minInstances }] : []
    })

    // Guards against the check passing because no functions were found.
    expect(endpoints.length).toBeGreaterThan(50)

    const alwaysOn = endpoints.filter(
      ({ minInstances }) => typeof minInstances === 'number' && minInstances > 0,
    )
    expect(alwaysOn).toEqual([])
  }, 30_000)
})
