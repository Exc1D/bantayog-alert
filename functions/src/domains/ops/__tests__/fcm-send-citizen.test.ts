import { beforeEach, describe, expect, it, vi } from 'vitest'

const sendEachForMulticast = vi.hoisted(() => vi.fn())
vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ sendEachForMulticast }) }))
vi.mock('../../../admin-init.js', async () => {
  const { adminTestDb } = await import('../../../__tests__/helpers/admin-test-db.js')
  return { adminDb: adminTestDb('fcm-send-citizen-test') }
})

import { adminDb as db } from '../../../admin-init.js'
import { phonesOf } from '../../alerts/phones.js'
import { sendFcmToCitizen } from '../fcm-send.js'

const news = { reportId: 'r1', title: 'Help is on the way', body: 'A team was sent.' }
const send = () => sendFcmToCitizen({ ...news, data: { reportId: 'r1' } })
const phones = (tokens: string[]) => db.doc('phones/ana').set({ tokens, isGuest: true })
const ok = { success: true }
const dead = {
  success: false,
  error: { code: 'messaging/registration-token-not-registered' },
}

beforeEach(async () => {
  sendEachForMulticast.mockReset().mockResolvedValue({ responses: [ok] })
  await db.recursiveDelete(db.collection('phones'))
  await db.doc('report_private/r1').set({ reporterUid: 'ana' })
})

describe('sendFcmToCitizen', () => {
  it('rings somebody without an account, at once', async () => {
    await phones(['phone-1'])
    expect(await send()).toEqual({ warnings: [] })
    expect(sendEachForMulticast).toHaveBeenCalledWith(
      expect.objectContaining({
        tokens: ['phone-1'],
        notification: { title: news.title, body: news.body },
        data: { reportId: 'r1' },
        webpush: { headers: { Urgency: 'high', TTL: '14400' } },
      }),
    )
  })

  it('says that there is no phone to ring', async () => {
    expect(await send()).toEqual({ warnings: ['fcm_no_token'] })
    await db.doc('report_private/r1').delete()
    expect(await send()).toEqual({ warnings: ['fcm_no_token'] })
    expect(sendEachForMulticast).not.toHaveBeenCalled()
  })

  it('is no failure when one of their phones is gone, and that one is forgotten', async () => {
    await phones(['old', 'phone-1'])
    sendEachForMulticast.mockResolvedValue({ responses: [dead, ok] })
    expect(await send()).toEqual({ warnings: [] })
    expect(await phonesOf(db, 'ana')).toEqual(['phone-1'])
  })

  it('tells the office when nothing rang', async () => {
    await phones(['old'])
    sendEachForMulticast.mockResolvedValue({ responses: [dead] })
    expect(await send()).toEqual({ warnings: ['fcm_one_token_invalid'] })
    expect(await phonesOf(db, 'ana')).toEqual([])
  })

  it('tries again when the line fails, and never throws', async () => {
    await phones(['phone-1'])
    sendEachForMulticast.mockRejectedValueOnce(new Error('offline'))
    expect(await send()).toEqual({ warnings: [] })
    sendEachForMulticast.mockRejectedValue(new Error('offline'))
    expect(await send()).toEqual({ warnings: ['fcm_network_error'] })
  })
})
