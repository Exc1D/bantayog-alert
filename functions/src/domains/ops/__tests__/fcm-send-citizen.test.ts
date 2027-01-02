import { beforeEach, describe, expect, it, vi } from 'vitest'

const sendEach = vi.hoisted(() => vi.fn())
vi.mock('firebase-admin/messaging', () => ({ getMessaging: () => ({ sendEach }) }))
vi.mock('../../../admin-init.js', async () => {
  const { adminTestDb } = await import('../../../__tests__/helpers/admin-test-db.js')
  return { adminDb: adminTestDb('fcm-send-citizen-test') }
})

import { adminDb as db } from '../../../admin-init.js'
import { phonesOf, savePhone } from '../../alerts/phones.js'
import { sendFcmToCitizen } from '../fcm-send.js'

const words = {
  en: { title: 'Help is on the way', body: 'A team was sent.' },
  fil: { title: 'May tulong na paparating', body: 'May pinadala nang team.' },
}
const send = () => sendFcmToCitizen({ reportId: 'r1', words, data: { reportId: 'r1' } })
const phones = async (tokens: string[], language: 'en' | 'fil' = 'en') => {
  for (const [i, token] of tokens.entries()) {
    const phone = { token, uid: 'ana', isGuest: true, topic: 'warnings-daet-en', language }
    await savePhone(db, { ...phone, updatedAt: -i }, undefined)
  }
}
const known = async () => (await phonesOf(db, 'ana')).map(({ token }) => token)
const ok = { success: true }
const dead = {
  success: false,
  error: { code: 'messaging/registration-token-not-registered' },
}

beforeEach(async () => {
  sendEach.mockReset().mockResolvedValue({ responses: [ok] })
  await db.recursiveDelete(db.collection('phones'))
  await db.doc('report_private/r1').set({ reporterUid: 'ana' })
})

describe('sendFcmToCitizen', () => {
  it('rings somebody without an account, at once', async () => {
    await phones(['phone-1'])
    expect(await send()).toEqual({ warnings: [] })
    expect(sendEach).toHaveBeenCalledWith([
      {
        ...{ token: 'phone-1', notification: words.en, data: { reportId: 'r1' } },
        webpush: { headers: { Urgency: 'high', TTL: '14400' } },
      },
    ])
  })

  it('speaks the language of each phone', async () => {
    await phones(['phone-1'], 'fil')
    await send()
    expect(sendEach).toHaveBeenCalledWith([expect.objectContaining({ notification: words.fil })])
  })

  it('says that there is no phone to ring', async () => {
    expect(await send()).toEqual({ warnings: ['fcm_no_token'] })
    await db.doc('report_private/r1').delete()
    expect(await send()).toEqual({ warnings: ['fcm_no_token'] })
    expect(sendEach).not.toHaveBeenCalled()
  })

  it('is no failure when one of their phones is gone, and that one is forgotten', async () => {
    await phones(['old', 'phone-1'])
    sendEach.mockResolvedValue({ responses: [dead, ok] })
    expect(await send()).toEqual({ warnings: [] })
    expect(await known()).toEqual(['phone-1'])
  })

  it('tells the office when nothing rang', async () => {
    await phones(['old'])
    sendEach.mockResolvedValue({ responses: [dead] })
    expect(await send()).toEqual({ warnings: ['fcm_one_token_invalid'] })
    expect(await known()).toEqual([])
  })

  it('tries again when the line fails, and never throws', async () => {
    await phones(['phone-1'])
    sendEach.mockRejectedValueOnce(new Error('offline'))
    expect(await send()).toEqual({ warnings: [] })
    sendEach.mockRejectedValue(new Error('offline'))
    expect(await send()).toEqual({ warnings: ['fcm_network_error'] })
  })
})
