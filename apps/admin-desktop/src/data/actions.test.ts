import { beforeEach, describe, expect, it, vi } from 'vitest'

const callables = vi.hoisted(() => ({
  verifyReport: vi.fn(),
  dispatchResponder: vi.fn(),
  mergeDuplicates: vi.fn(),
  teamPhoto: vi.fn(),
}))
vi.mock('../services/callables', () => ({ callables }))
vi.mock('../app/firebase', () => ({ db: {}, functions: {} }))

import { confirmReal, joinReports, loadTeamPhoto, sendTeams } from './actions'

const lost = Object.assign(new Error('unavailable'), { code: 'functions/unavailable' })

describe('admin actions', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('uses the same key when it tries again, so nobody is sent twice', async () => {
    callables.dispatchResponder.mockRejectedValueOnce(lost).mockResolvedValue({ dispatchId: 'd1' })
    const result = await sendTeams('i1', ['r1'])
    expect(result.sent).toEqual([{ uid: 'r1', dispatchId: 'd1' }])
    const keys = callables.dispatchResponder.mock.calls.map(
      ([payload]) => (payload as { idempotencyKey: string }).idempotencyKey,
    )
    expect(keys).toHaveLength(2)
    expect(new Set(keys).size).toBe(1)
  })

  it('does not go on asking for a photo that was deleted', async () => {
    const gone = Object.assign(new Error('gone'), { code: 'functions/not-found' })
    callables.teamPhoto
      .mockRejectedValueOnce(gone)
      .mockRejectedValueOnce(lost)
      .mockResolvedValue({ mimeType: 'image/webp', data: 'AA==' })
    expect(await loadTeamPhoto('p1')).toBeNull()
    await expect(loadTeamPhoto('p2')).rejects.toBe(lost)
    expect(await loadTeamPhoto('p2')).toBe('data:image/webp;base64,AA==')
  })

  it('still sends the others when one person cannot go', async () => {
    const refused = new Error('Responder is not available')
    callables.dispatchResponder
      .mockRejectedValueOnce(refused)
      .mockResolvedValueOnce({ dispatchId: 'd2' })
    expect(await sendTeams('i1', ['r1', 'r2'])).toEqual({
      sent: [{ uid: 'r2', dispatchId: 'd2' }],
      failed: [{ uid: 'r1', error: refused }],
      unknown: [],
    })
    expect(callables.dispatchResponder).toHaveBeenCalledTimes(2)
  })

  it('does not call it failed when only the answer got lost', async () => {
    callables.dispatchResponder.mockRejectedValue(
      Object.assign(new Error('internal'), { code: 'functions/internal' }),
    )
    const { sent, failed, unknown } = await sendTeams('i1', ['r1'])
    expect([sent, failed]).toEqual([[], []])
    const [first] = callables.dispatchResponder.mock.calls[0] as [{ idempotencyKey: string }]
    expect(unknown).toEqual([{ uid: 'r1', incidentId: 'i1', idempotencyKey: first.idempotencyKey }])
  })

  it('confirms in one step, or in two with older functions', async () => {
    callables.verifyReport.mockResolvedValueOnce({ status: 'verified' })
    await confirmReal({ id: 'i1', status: 'new' })
    expect(callables.verifyReport).toHaveBeenCalledTimes(1)
    callables.verifyReport
      .mockResolvedValueOnce({ status: 'awaiting_verify' })
      .mockResolvedValueOnce({ status: 'verified' })
    await confirmReal({ id: 'i1', status: 'new' }, 'Fire near the market.')
    expect(callables.verifyReport).toHaveBeenCalledTimes(3)
    expect(callables.verifyReport).toHaveBeenLastCalledWith(
      expect.objectContaining({ scrubbedDescription: 'Fire near the market.' }),
    )
  })

  it('does not confirm twice', async () => {
    await confirmReal({ id: 'i1', status: 'verified' })
    expect(callables.verifyReport).not.toHaveBeenCalled()
  })

  it('reports a refused join as a failure', async () => {
    callables.mergeDuplicates.mockResolvedValue({ success: false, errorCode: 'permission-denied' })
    await expect(joinReports('a', ['b'])).rejects.toThrow('permission-denied')
  })
})
