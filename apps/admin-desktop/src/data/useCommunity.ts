import { useMemo } from 'react'
import { collection, limit, orderBy, query, where } from 'firebase/firestore'
import {
  postingStopOf,
  verdictOf,
  WHOLE_PROVINCE,
  type StopReason,
  type Verdict,
  flagCountsOf,
  type FlagCounts,
} from '@bantayog/shared-validators'
import { db } from '../app/firebase'
import { toMillis } from '../lib/incidents'
import { townName } from '../lib/scope'
import { placeLine } from '../lib/words'
import { useLive } from './LiveData'
import { useLiveQuery } from './useLiveQuery'
import { useMyTowns } from './useMyTowns'

export interface Post {
  id: string
  author: string
  body: string
  place: string
  townId: string
  postedAt: number
  /** How many citizens flagged it, ever. */
  flags: number
  /** What they say is wrong with it. */
  flaggedAs: FlagCounts
  /** Nobody here has looked at the flags yet. */
  isFlagged: boolean
  shown: boolean
  /** Written by an office, like "Daet MDRRMO". */
  office?: string
  isPinned: boolean
  verdict?: Verdict
}

export interface Stopped {
  id: string
  postId: string
  author: string
  lastWords: string
  townId: string
  office: string
  why: StopReason
  until: number | null
  at: number
}

const words = (value: unknown) => (typeof value === 'string' ? value : '')

function toPost(id: string, data: Record<string, unknown>): Post {
  const verdict = verdictOf(data.verdict)
  const townId = words(data.municipalityId)
  return {
    ...{ id, townId, author: words(data.authorUid), body: words(data.body) },
    place: placeLine({
      barangay: words(data.barangayLabel),
      town: words(data.municipalityLabel) || townName(townId),
    }),
    postedAt: toMillis(data.createdAt),
    flags: typeof data.reportedCount === 'number' ? data.reportedCount : 0,
    flaggedAs: flagCountsOf(data.flags),
    isFlagged: data.isFlagged === true,
    shown: data.visibility === 'public',
    isPinned: data.isPinned === true,
    ...(words(data.office) && { office: words(data.office) }),
    ...(verdict && { verdict }),
  }
}

function toStopped(id: string, data: Record<string, unknown>): Stopped | null {
  const stop = postingStopOf(data)
  return (
    (stop && {
      ...{ id, ...stop, postId: words(data.postId), author: words(data.uid) },
      ...{ lastWords: words(data.lastWords), townId: words(data.municipalityId) },
      at: toMillis(data.at),
    }) ??
    null
  )
}

const posts = () => collection(db, 'situation_updates')
const isShown = where('visibility', '==', 'public')
/** As many as a citizen's phone gets. */
const FEED_LIMIT = 100

/** Posts that citizens flagged, and nobody here has looked at. An agency has no say in it. */
export function useFlagged(): Post[] {
  const { scope } = useLive()
  const towns = useMyTowns()
  return useLiveQuery(
    scope.level === 'agency' ? null : `posts:flagged:${towns.join()}`,
    () => query(posts(), where('municipalityId', 'in', towns), where('isFlagged', '==', true)),
    toPost,
  ).items
}

/** The feed as citizens have it, what was hidden, and who may not post. */
export function useCommunity() {
  const { scope } = useLive()
  const towns = useMyTowns()
  const mine = scope.level === 'province' ? [...towns, WHOLE_PROVINCE] : towns
  const here = mine.join()
  const recent = useLiveQuery(
    'posts:recent',
    () => query(posts(), isShown, orderBy('createdAt', 'desc'), limit(FEED_LIMIT)),
    toPost,
  )
  const pinned = useLiveQuery(
    'posts:pinned',
    () => query(posts(), isShown, where('isPinned', '==', true)),
    toPost,
  )
  const hidden = useLiveQuery(
    `posts:hidden:${here}`,
    () =>
      query(
        posts(),
        where('municipalityId', 'in', mine),
        where('visibility', '==', 'internal'),
        limit(FEED_LIMIT),
      ),
    toPost,
  )
  const stopped = useLiveQuery(
    `posting-stops:${here}`,
    () =>
      query(
        collection(db, 'moderation_incidents'),
        where('kind', '==', 'posting_stop'),
        // Whoever the province stopped cannot post here either.
        where('municipalityId', 'in', [...new Set([...mine, WHOLE_PROVINCE])]),
      ),
    toStopped,
  )
  const flagged = useFlagged()
  const shown = useMemo(() => {
    const all = new Map([...pinned.items, ...flagged, ...recent.items].map((one) => [one.id, one]))
    const isHere = ({ townId }: Post) =>
      here.split(',').includes(townId) || townId === WHOLE_PROVINCE
    return [...all.values()]
      .filter((post) => post.shown && isHere(post))
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.postedAt - a.postedAt)
  }, [pinned.items, flagged, recent.items, here])
  return {
    shown,
    hidden: hidden.items,
    stopped: stopped.items.flatMap((one) => one ?? []),
    ready: recent.ready,
    canChange: ({ townId }: Pick<Post, 'townId'>) => here.split(',').includes(townId),
  }
}
