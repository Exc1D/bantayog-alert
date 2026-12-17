import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

describe('admin-init', () => {
  const originalVitest = process.env.VITEST
  const originalEmulatorHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST

  beforeEach(() => {
    vi.resetModules()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    if (originalVitest === undefined) {
      delete process.env.VITEST
    } else {
      process.env.VITEST = originalVitest
    }
    if (originalEmulatorHost === undefined) {
      delete process.env.FIREBASE_DATABASE_EMULATOR_HOST
    } else {
      process.env.FIREBASE_DATABASE_EMULATOR_HOST = originalEmulatorHost
    }
  })

  it('falls back to ADC when no Firebase app exists and VITEST is unset', async () => {
    const initializeAppMock = vi.fn(() => ({ name: '[DEFAULT]' }))
    vi.doMock('firebase-admin/app', () => ({
      getApps: vi.fn(() => []),
      initializeApp: initializeAppMock,
    }))
    vi.doMock('firebase-admin/auth', () => ({
      getAuth: vi.fn(() => ({})),
    }))
    vi.doMock('firebase-admin/firestore', () => ({
      getFirestore: vi.fn(() => ({})),
    }))
    vi.doMock('firebase-admin/database', () => ({
      getDatabase: vi.fn(() => ({})),
    }))

    delete process.env.VITEST
    delete process.env.FIREBASE_DATABASE_EMULATOR_HOST

    await import('../admin-init.js')

    // No throw, and initializeApp called with undefined so the SDK falls back
    // to FIREBASE_CONFIG / Application Default Credentials.
    expect(initializeAppMock).toHaveBeenCalledWith(undefined)
  })

  it('uses FIREBASE_DATABASE_EMULATOR_HOST when VITEST is set and an emulator host is configured', async () => {
    const initializeAppMock = vi.fn(() => ({ name: '[DEFAULT]' }))
    vi.doMock('firebase-admin/app', () => ({
      getApps: vi.fn(() => []),
      initializeApp: initializeAppMock,
    }))
    vi.doMock('firebase-admin/auth', () => ({
      getAuth: vi.fn(() => ({})),
    }))
    vi.doMock('firebase-admin/firestore', () => ({
      getFirestore: vi.fn(() => ({})),
    }))
    vi.doMock('firebase-admin/database', () => ({
      getDatabase: vi.fn(() => ({})),
    }))

    process.env.VITEST = 'true'
    delete process.env.FIREBASE_DATABASE_EMULATOR_HOST

    await import('../admin-init.js')

    expect(initializeAppMock).toHaveBeenCalledWith({
      databaseURL: 'http://127.0.0.1:9000?ns=demo',
    })
    expect(console.warn).toHaveBeenCalledWith(
      '[admin-init] VITEST mode: using dummy RTDB URL. Emulator must be running.',
    )
  })

  it('defaults to 127.0.0.1:9000 when VITEST is set but FIREBASE_DATABASE_EMULATOR_HOST is unset', async () => {
    const initializeAppMock = vi.fn(() => ({ name: '[DEFAULT]' }))
    vi.doMock('firebase-admin/app', () => ({
      getApps: vi.fn(() => []),
      initializeApp: initializeAppMock,
    }))
    vi.doMock('firebase-admin/auth', () => ({
      getAuth: vi.fn(() => ({})),
    }))
    vi.doMock('firebase-admin/firestore', () => ({
      getFirestore: vi.fn(() => ({})),
    }))
    vi.doMock('firebase-admin/database', () => ({
      getDatabase: vi.fn(() => ({})),
    }))

    process.env.VITEST = 'true'
    delete process.env.FIREBASE_DATABASE_EMULATOR_HOST

    await import('../admin-init.js')

    expect(initializeAppMock).toHaveBeenCalledWith({
      databaseURL: 'http://127.0.0.1:9000?ns=demo',
    })
  })
})

describe('getDefaultBucketName', () => {
  const originalBucket = process.env.STORAGE_BUCKET
  const originalConfig = process.env.FIREBASE_CONFIG

  async function loadAdminInit() {
    vi.resetModules()
    vi.doMock('firebase-admin/app', () => ({
      getApps: vi.fn(() => [{ name: '[DEFAULT]' }]),
      initializeApp: vi.fn(),
    }))
    vi.doMock('firebase-admin/auth', () => ({ getAuth: vi.fn(() => ({})) }))
    vi.doMock('firebase-admin/firestore', () => ({ getFirestore: vi.fn(() => ({})) }))
    vi.doMock('firebase-admin/database', () => ({ getDatabase: vi.fn(() => ({})) }))
    return import('../admin-init.js')
  }

  afterEach(() => {
    if (originalBucket === undefined) delete process.env.STORAGE_BUCKET
    else process.env.STORAGE_BUCKET = originalBucket
    if (originalConfig === undefined) delete process.env.FIREBASE_CONFIG
    else process.env.FIREBASE_CONFIG = originalConfig
  })

  it('uses the bucket Cloud Functions puts in FIREBASE_CONFIG, not a guess from the project ID', async () => {
    // New projects get <id>.firebasestorage.app; guessing <id>.appspot.com
    // signs uploads for a bucket the media trigger never sees.
    delete process.env.STORAGE_BUCKET
    process.env.FIREBASE_CONFIG = JSON.stringify({
      projectId: 'bantayogalert-staging',
      storageBucket: 'bantayogalert-staging.firebasestorage.app',
    })
    const { getDefaultBucketName } = await loadAdminInit()
    expect(getDefaultBucketName()).toBe('bantayogalert-staging.firebasestorage.app')
  })

  it('lets STORAGE_BUCKET override FIREBASE_CONFIG', async () => {
    process.env.STORAGE_BUCKET = 'override-bucket'
    process.env.FIREBASE_CONFIG = JSON.stringify({ storageBucket: 'config-bucket' })
    const { getDefaultBucketName } = await loadAdminInit()
    expect(getDefaultBucketName()).toBe('override-bucket')
  })

  it('throws instead of guessing when no bucket is configured', async () => {
    delete process.env.STORAGE_BUCKET
    process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'p' })
    const { getDefaultBucketName } = await loadAdminInit()
    expect(() => getDefaultBucketName()).toThrow(/storage bucket/i)
  })
})
