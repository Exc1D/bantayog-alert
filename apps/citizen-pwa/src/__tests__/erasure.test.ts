import { describe, it, expect, vi, beforeEach } from 'vitest'

const { asked, mockCallable, mockSignOut } = vi.hoisted(() => ({
  asked: vi.fn(),
  mockCallable: vi.fn(),
  mockSignOut: vi.fn(),
}))
vi.mock('../services/firebase.js', () => ({
  fns: vi.fn(),
  auth: vi.fn(),
  httpsCallable: (_: unknown, name: string) => {
    asked(name)
    return mockCallable
  },
}))
vi.mock('firebase/auth', () => ({ signOut: mockSignOut }))

import { deleteGuestAndSignOut, requestDataErasureAndSignOut } from '../services/erasure.js'
import { loadReports, saveReport, type StoredReport } from '../services/localForageReports.js'

beforeEach(() => {
  mockCallable.mockClear()
  mockSignOut.mockClear()
  mockCallable.mockResolvedValue({ data: {} })
  mockSignOut.mockResolvedValue(undefined)
})

describe('requestDataErasureAndSignOut', () => {
  it('calls requestDataErasure callable then signOut', async () => {
    await requestDataErasureAndSignOut()
    expect(mockCallable).toHaveBeenCalledWith({})
    expect(mockSignOut).toHaveBeenCalled()
  })

  it('throws if callable fails without calling signOut', async () => {
    mockCallable.mockRejectedValueOnce({ code: 'internal' })
    await expect(requestDataErasureAndSignOut()).rejects.toMatchObject({ code: 'internal' })
    expect(mockSignOut).not.toHaveBeenCalled()
  })

  it('still calls signOut if already-exists error (prior request pending)', async () => {
    mockCallable.mockRejectedValueOnce({ code: 'already-exists' })
    // already-exists means a prior request is in-flight; treat as success
    // so the user is signed out and the UI transitions to goodbye
    await requestDataErasureAndSignOut()
    expect(mockSignOut).toHaveBeenCalled()
  })
})

describe('deleteGuestAndSignOut', () => {
  const SENT: StoredReport = {
    ...{ publicRef: 'abcd1234', secret: 's', reportType: 'flood', severity: 'high' },
    ...{ lat: 14.1, lng: 122.9, submittedAt: 1 },
  }

  it('forgets the sent reports on the phone, and says if the office looks first', async () => {
    await saveReport(SENT)
    mockCallable.mockResolvedValueOnce({ data: { deleted: false } })
    expect(await deleteGuestAndSignOut()).toBe(false)
    expect(asked).toHaveBeenLastCalledWith('deleteOwnAnonymousAccount')
    expect(await loadReports()).toEqual([])
    expect(mockSignOut).toHaveBeenCalled()
  })

  it('keeps everything when the server did not hear it', async () => {
    await saveReport(SENT)
    mockCallable.mockRejectedValueOnce(new Error('offline'))
    await expect(deleteGuestAndSignOut()).rejects.toThrow('offline')
    expect(await loadReports()).toEqual([SENT])
    expect(mockSignOut).not.toHaveBeenCalled()
  })
})
