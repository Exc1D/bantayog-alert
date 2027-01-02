import { afterEach, expect, it, vi } from 'vitest'
import { closeAlert } from './lock-screen-answer'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('takes away every alert of this job, also one about a road, and none of another', async () => {
  const closed: string[] = []
  const alerts = ['job-d1', 'news-d1', 'news-d1-Gaboc bridge', 'news-d12', 'job-d2'].map((tag) => ({
    tag,
    close: () => closed.push(tag),
  }))
  const getRegistration = () => Promise.resolve({ getNotifications: () => Promise.resolve(alerts) })
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration } })
  await closeAlert('d1')
  expect(closed).toEqual(['job-d1', 'news-d1', 'news-d1-Gaboc bridge'])
})
