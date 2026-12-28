import { recall, remember } from '../lib/remember'
import type { Job } from './job'

const isJob = (value: unknown): value is Job =>
  typeof value === 'object' && value !== null && 'id' in value && 'stage' in value

const jobsIn = (store: string): Job[] => {
  const saved = recall(store)
  return Array.isArray(saved) ? saved.filter(isJob) : []
}
const saveJobs = (store: string, jobs: Job[]) => {
  remember(store, jobs.length > 0 ? jobs : null)
}

/** The open jobs as the office last told them. Shown at once, long before there is a line. */
export const rememberedJobs = (uid: string) => jobsIn(`open:${uid}`)
export const rememberJobs = (uid: string, jobs: Job[]) => {
  saveJobs(`open:${uid}`, jobs)
}

export const rememberedSosJobs = (uid: string) => jobsIn(`sos-jobs:${uid}`)
export const rememberSosJobs = (uid: string, jobs: Job[]) => {
  saveJobs(`sos-jobs:${uid}`, jobs)
}

/**
 * The jobs this phone has shown as open. When one of them is not open any more,
 * the responder must be told why, also when the app was closed at that moment.
 */
export const seenJobs = (uid: string): string[] => {
  const saved = recall(`jobs:${uid}`)
  return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : []
}
export const saveSeenJobs = (uid: string, ids: string[]) => {
  remember(`jobs:${uid}`, ids)
}
