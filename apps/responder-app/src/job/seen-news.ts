import type { JobNow } from '../data/job'
import { recall, remember } from '../lib/remember'

const store = (jobId: string) => `news:${jobId}`

export const hasUnseenNews = ({ id, news }: JobNow) =>
  news !== undefined && news.at > Number(recall(store(id)))

export function rememberSeen(jobId: string, newsAt: number): void {
  remember(store(jobId), newsAt)
}

/** They took their answer back, so the question comes back too. */
export function askAgain(jobId: string): void {
  remember(store(jobId), null)
}
