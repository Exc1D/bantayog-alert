import { beforeAll, describe, expect, it, vi } from 'vitest'
import { runJobs } from '../scheduled.js'

// The storage trigger reads the bucket name while index.ts loads.
vi.hoisted(() => {
  process.env.GCLOUD_PROJECT ??= 'demo-scheduled-jobs'
  process.env.FIREBASE_CONFIG ??= JSON.stringify({
    projectId: 'demo-scheduled-jobs',
    databaseURL: 'https://demo-scheduled-jobs.firebaseio.com',
    storageBucket: 'demo-scheduled-jobs.appspot.com',
  })
})

interface DeployedFunction {
  __endpoint?: { scheduleTrigger?: { schedule?: string }; region?: string[] }
}

describe('deployed scheduled jobs', () => {
  let schedules: Record<string, string | undefined>

  beforeAll(async () => {
    const index = (await import('../index.js')) as unknown as Record<string, DeployedFunction>
    schedules = Object.fromEntries(
      Object.entries(index)
        .filter(([, fn]) => fn.__endpoint?.scheduleTrigger)
        .map(([name, fn]) => [name, fn.__endpoint?.scheduleTrigger?.schedule]),
    )
  }, 60_000)

  // Cloud Scheduler gives 3 free jobs per billing account and each job runs
  // even with no users. Add work to one of these instead of a fourth job.
  it('stays within the 3 free Cloud Scheduler jobs', () => {
    expect(schedules).toEqual({
      everyMinuteJobs: 'every 1 minutes',
      everyFiveMinutesJobs: 'every 5 minutes',
      dailyJobs: 'every 24 hours',
    })
  })
})

describe('runJobs', () => {
  it('still runs the other jobs when one fails, then reports the failure', async () => {
    const after = vi.fn(() => Promise.resolve())

    await expect(
      runJobs({ broken: () => Promise.reject(new Error('boom')), after }),
    ).rejects.toThrow('broken')
    expect(after).toHaveBeenCalledOnce()
  })

  it('catches a job that throws before returning a promise', async () => {
    const after = vi.fn(() => Promise.resolve())
    const broken = (): Promise<void> => {
      throw new Error('boom')
    }

    await expect(runJobs({ broken, after })).rejects.toThrow('broken')
    expect(after).toHaveBeenCalledOnce()
  })

  it('succeeds when every job succeeds', async () => {
    await expect(runJobs({ ok: () => Promise.resolve() })).resolves.toBeUndefined()
  })
})
