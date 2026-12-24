import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import type { Messaging } from 'firebase-admin/messaging'
import { guardInitTestEnvironment } from '../../../__tests__/helpers/emulator-guard.js'
import { auditExportHealthCheckCore } from '../audit-export-health-check.js'

const itif = (condition: boolean) => (condition ? it : it.skip)

const projectId = 'audit-health-test'
// Top-level await, not beforeAll: itif(available) is decided at collection time.
const { env, available } = await guardInitTestEnvironment(
  { projectId, firestore: { host: 'localhost', port: 8081 } },
  'audit-export-health-check',
)
const db = getFirestore(initializeApp({ projectId }, projectId))

const now = 1713350400000
const minutesAgo = (m: number) => now - m * 60 * 1000
const mockSend = vi.fn().mockResolvedValue('message-id')
const runCheck = () =>
  auditExportHealthCheckCore(db, { send: mockSend } as unknown as Messaging, { now: () => now })

const seedHeartbeat = (lastSuccessAt: number) =>
  db.doc('system_health/audit_export_batch').set({ lastSuccessAt })
const seedDeadLetter = (category: string, createdAt: number) =>
  db.collection('dead_letters').add({ category, createdAt })

beforeEach(async () => {
  mockSend.mockClear()
  await env?.clearFirestore()
})
afterAll(async () => {
  await env?.cleanup()
})

describe('auditExportHealthCheckCore', () => {
  itif(available)('is healthy when nothing failed, even with no audit events', async () => {
    await seedHeartbeat(minutesAgo(5))

    expect(await runCheck()).toEqual({ streamFailures: 0, batchGapSeconds: 300, healthy: true })
    expect(mockSend).not.toHaveBeenCalled()
    expect((await db.doc('system_health/latest').get()).get('healthy')).toBe(true)
  })

  itif(available)('alerts when an audit event recently failed to stream', async () => {
    await seedHeartbeat(minutesAgo(5))
    await seedDeadLetter('audit_stream', minutesAgo(10))

    expect(await runCheck()).toMatchObject({ streamFailures: 1, healthy: false })
    expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({ topic: 'superadmin-alerts' }))
  })

  itif(available)('ignores old failures and other dead-letter categories', async () => {
    await seedHeartbeat(minutesAgo(5))
    await seedDeadLetter('audit_stream', minutesAgo(16))
    await seedDeadLetter('something_else', minutesAgo(1))

    expect(await runCheck()).toMatchObject({ streamFailures: 0, healthy: true })
  })

  itif(available)('alerts when the batch export has stopped succeeding', async () => {
    await seedHeartbeat(minutesAgo(15))

    expect(await runCheck()).toMatchObject({ batchGapSeconds: 900, healthy: false })
    expect(mockSend).toHaveBeenCalled()
  })

  itif(available)('alerts when the batch export has never succeeded', async () => {
    expect(await runCheck()).toMatchObject({ healthy: false })
  })
})
