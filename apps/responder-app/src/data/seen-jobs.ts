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

/** The server takes an SOS for a job for twelve hours after it. */
const WAY_HOME_MS = 6 * 60 * 60_000

/** The danger is not over when the job is: they still have to get home. */
export function lastJob(uid: string): Job | null {
  const { job, at } = (recall(`last-job:${uid}`) ?? {}) as { job?: unknown; at?: number }
  return isJob(job) && Date.now() - Number(at) < WAY_HOME_MS ? job : null
}
export const rememberLastJob = (uid: string, job: Job) => {
  remember(`last-job:${uid}`, { job, at: Date.now() })
}

export const forgetLastJob = (uid: string) => {
  remember(`last-job:${uid}`, null)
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

/** Where the last word about a finished job is kept, once the office has it. */
export const lastTold = (uid: string) => `told:${uid}`
/** The words got there, and the photo they are about never will. */
export function forgetPhotoTold(uid: string, photoId: string): void {
  const told = recall(lastTold(uid)) as { update?: { photoUploadId?: string } } | null
  if (told?.update?.photoUploadId === photoId) remember(lastTold(uid), null)
}

/** When the last job was over for them. */
export const backAt = (uid: string) => `back:${uid}`
