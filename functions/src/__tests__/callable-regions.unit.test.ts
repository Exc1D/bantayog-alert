import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// The apps call every function in asia-southeast1. A function without an
// explicit region deploys to us-central1, where the apps cannot find it.
// Loads the real entry point, so new functions are covered automatically.
describe('deployed function regions', () => {
  beforeAll(() => {
    vi.stubEnv('GCLOUD_PROJECT', 'demo-callable-regions')
    vi.stubEnv(
      'FIREBASE_CONFIG',
      JSON.stringify({
        projectId: 'demo-callable-regions',
        storageBucket: 'demo-callable-regions.firebasestorage.app',
        databaseURL: 'https://demo-callable-regions.firebaseio.com',
      }),
    )
  })

  afterAll(() => {
    vi.unstubAllEnvs()
  })

  it('pins every function to asia-southeast1', async () => {
    const entryPoint: Record<string, unknown> = await import('../index.js')
    const endpoints = Object.entries(entryPoint).flatMap(([name, value]) => {
      const endpoint = (value as { __endpoint?: { region?: unknown } }).__endpoint
      return endpoint ? [{ name, region: endpoint.region }] : []
    })

    // Guards against the check passing because no functions were found.
    expect(endpoints.length).toBeGreaterThan(50)

    const elsewhere = endpoints.filter(
      ({ region }) => !Array.isArray(region) || region.join() !== 'asia-southeast1',
    )
    expect(elsewhere).toEqual([])
  }, 30_000)
})
