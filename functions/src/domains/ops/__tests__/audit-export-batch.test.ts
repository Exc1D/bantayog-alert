import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Firestore } from 'firebase-admin/firestore'

const mockInsert = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const mockGetEntries = vi.hoisted(() => vi.fn().mockResolvedValue([[]]))

vi.mock('@google-cloud/logging', () => ({
  Logging: class {
    log() {
      return { getEntries: mockGetEntries }
    }
  },
}))

vi.mock('@google-cloud/bigquery', () => ({
  BigQuery: class {
    dataset() {
      return {
        table() {
          return { insert: mockInsert }
        },
      }
    }
  },
}))

import { auditExportBatchCore } from '../audit-export-batch.js'

const mockSet = vi.fn().mockResolvedValue(undefined)
const mockDoc = vi.fn(() => ({ set: mockSet }))
const db = { doc: mockDoc } as unknown as Firestore

beforeEach(() => {
  mockSet.mockClear()
  mockInsert.mockClear()
  mockGetEntries.mockClear()
})

describe('auditExportBatchCore', () => {
  it('loads Cloud Logging lazily to preserve the Firestore emulator protobuf root', () => {
    const sourceFile = import.meta.url.endsWith('.js')
      ? '../audit-export-batch.js'
      : '../audit-export-batch.ts'
    const source = readFileSync(new URL(sourceFile, import.meta.url), 'utf8')

    expect(source).not.toMatch(/^import .*@google-cloud\/logging/m)
    expect(source).not.toMatch(/^const logging = new Logging\(/m)
    expect(source).toContain("await import('@google-cloud/logging')")
  })

  it('records a successful run when no log entries exist', async () => {
    mockGetEntries.mockResolvedValueOnce([[]])
    const result = await auditExportBatchCore({
      db,
      bqTable: { insert: mockInsert },
      loggingLog: { getEntries: mockGetEntries },
      now: () => 1713350400000,
    })
    expect(result.exported).toBe(0)
    expect(mockInsert).not.toHaveBeenCalled()
    expect(mockDoc).toHaveBeenCalledWith('system_health/audit_export_batch')
    expect(mockSet).toHaveBeenCalledWith({ lastSuccessAt: 1713350400000 })
  })

  it('inserts mapped rows into BigQuery', async () => {
    mockGetEntries.mockResolvedValueOnce([
      [
        {
          metadata: {
            insertId: 'log-entry-1',
            logName: 'test-log',
            resource: { type: 'global' },
            timestamp: '2024-01-01T00:00:00Z',
          },
          data: { action: 'login' },
        },
      ],
    ])
    const result = await auditExportBatchCore({
      db,
      bqTable: { insert: mockInsert },
      loggingLog: { getEntries: mockGetEntries },
    })
    expect(result.exported).toBe(1)
    expect(mockSet).toHaveBeenCalledOnce()
    expect(mockInsert).toHaveBeenCalledWith(
      [
        {
          insertId: 'log-entry-1',
          json: {
            log_name: 'test-log',
            resource: JSON.stringify({ type: 'global' }),
            payload: JSON.stringify({ action: 'login' }),
            timestamp: '2024-01-01T00:00:00Z',
          },
        },
      ],
      { raw: true },
    )
  })

  // Gap 7: BQ insert failure must propagate so scheduled function retries
  it('throws when BigQuery insert fails', async () => {
    mockGetEntries.mockResolvedValueOnce([
      [
        {
          metadata: { logName: 'test-log', resource: {}, timestamp: '2024-01-01T00:00:00Z' },
          data: {},
        },
      ],
    ])
    mockInsert.mockRejectedValueOnce(new Error('bq insert failed'))

    await expect(
      auditExportBatchCore({
        db,
        bqTable: { insert: mockInsert },
        loggingLog: { getEntries: mockGetEntries },
      }),
    ).rejects.toThrow('BigQuery insert failed')

    expect(mockInsert).toHaveBeenCalled()
    expect(mockSet).not.toHaveBeenCalled()
  })
})
