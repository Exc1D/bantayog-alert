import { expect, it, vi } from 'vitest'

const ran = vi.hoisted(() => [] as string[])
const job = vi.hoisted(() => (name: string) => ({
  [name]: () => {
    ran.push(name)
    return Promise.resolve()
  },
}))

vi.mock('../domains/reports/inbox-reconciliation-sweep.js', () => job('inboxReconciliationSweep'))
vi.mock('../domains/ops/admin-operations-sweep.js', () => job('adminOperationsSweep'))
vi.mock('../domains/erasure/erasure-sweep.js', () => job('erasureSweep'))
vi.mock('../domains/ops/audit-export-batch.js', () => job('auditExportBatch'))
vi.mock('../domains/ops/audit-export-health-check.js', () => job('auditExportHealthCheck'))

import { everyFiveMinutesJobs } from '../scheduled.js'

// The audit jobs were once left out of every schedule, so nothing ran them.
it('runs every five-minute job, including the audit export and its health check', async () => {
  await everyFiveMinutesJobs.run({ scheduleTime: '2024-01-01T00:00:00Z' })

  expect(ran.sort()).toEqual([
    'adminOperationsSweep',
    'auditExportBatch',
    'auditExportHealthCheck',
    'erasureSweep',
    'inboxReconciliationSweep',
  ])
})
