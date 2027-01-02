import { postingStopOf, type PostingStop } from '@bantayog/shared-validators'

/** Who stopped this person from posting, when that is why a post did not go through. */
export function stopFrom(error: unknown): PostingStop | undefined {
  const { code, details } = (error ?? {}) as { code?: unknown; details?: unknown }
  return code === 'functions/failed-precondition' ? postingStopOf(details) : undefined
}
