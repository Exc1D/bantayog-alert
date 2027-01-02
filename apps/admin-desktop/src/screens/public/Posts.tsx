import { useCallback, useState, type ReactNode } from 'react'
import { BadgeCheck, CircleX, PencilLine, Pin } from 'lucide-react'
import { WHOLE_PROVINCE, type StopReason } from '@bantayog/shared-validators'
import { allowPosting, judgePost } from '../../data/actions'
import { useCommunity, type Post, type Stopped } from '../../data/useCommunity'
import { useNow } from '../../data/useNow'
import { townName } from '../../lib/scope'
import { ago, clockDay, count } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button, Tag } from '../../ui/ui'
import { Nothing } from '../Nothing'
import { Item, ShowHide } from './Item'
import { StopDialog, VerdictDialog, WriteDialog } from './PostDialogs'

type Asking = { kind: 'verdict' | 'stop'; post: Post } | { kind: 'write' }

function Change({
  about,
  look,
  done,
  change,
  children,
}: {
  about: Post
  look?: 'act'
  done: string
  change: Parameters<typeof judgePost>[1]
  children: ReactNode
}) {
  const [busy, run] = useAction()
  return (
    <Button
      {...(look && { look })}
      busy={busy}
      onClick={() => {
        void run(() => judgePost(about.id, change), done)
      }}
    >
      {children}
    </Button>
  )
}

function WhatWeSaid({ post: { verdict } }: { post: Post }) {
  if (!verdict) return null
  const Icon = verdict.isTrue ? BadgeCheck : CircleX
  return (
    <p className="mt-2 flex gap-2 rounded-lg bg-raised px-3 py-2">
      <Icon
        size={20}
        className={`mt-0.5 shrink-0 ${verdict.isTrue ? 'text-good' : 'text-warn'}`}
        aria-hidden="true"
      />
      <span>
        <strong>
          {verdict.office}: it is {verdict.isTrue ? 'true' : 'not true'}.
        </strong>{' '}
        {verdict.words}
      </span>
    </p>
  )
}

/** Citizens flagged it, and somebody here has looked. */
function CanStay({ post }: { post: Post }) {
  if (!post.isFlagged) return null
  return (
    <Change about={post} change={{ kind: 'keep' }} done="It stays in the feed.">
      It can stay
    </Change>
  )
}

function OfficeButtons({ post }: { post: Post }) {
  return (
    <>
      <CanStay post={post} />
      <Change
        about={post}
        change={{ kind: 'pin', isPinned: !post.isPinned }}
        done={post.isPinned ? 'It is no longer at the top.' : 'It stays at the top now.'}
      >
        {post.isPinned ? 'Take it from the top' : 'Keep it at the top'}
      </Change>
      <ShowHide surface="feed" id={post.id} shown={post.shown} about={post.body} />
    </>
  )
}

interface RowProps {
  post: Post
  isStopped: boolean
  onAsk: (asking: Asking) => void
}

function NeighborButtons({ post, isStopped, onAsk }: RowProps) {
  return (
    <>
      <Button
        {...(post.isFlagged && { look: 'act' })}
        onClick={() => {
          onAsk({ kind: 'verdict', post })
        }}
      >
        {post.verdict ? 'Change what we said' : 'Say if it is true'}
      </Button>
      <CanStay post={post} />
      <ShowHide surface="feed" id={post.id} shown={post.shown} about={post.body} />
      {!isStopped && (
        <Button
          look="bare"
          onClick={() => {
            onAsk({ kind: 'stop', post })
          }}
        >
          Stop this person
        </Button>
      )}
    </>
  )
}

function PostRow({ post, canChange, isStopped, onAsk }: RowProps & { canChange: boolean }) {
  const now = useNow(60_000)
  const title = post.office ?? `A neighbor in ${post.place}`
  return (
    <Item
      title={title}
      meta={ago(post.postedAt, now)}
      body={post.body}
      shown={post.shown}
      note={<WhatWeSaid post={post} />}
      tag={
        <>
          {post.isPinned && (
            <Tag>
              <Pin size={14} aria-hidden="true" /> At the top
            </Tag>
          )}
          {post.isFlagged && <Tag tone="warn">{flagLine(post)}</Tag>}
          {isStopped && <Tag>This person may not post now</Tag>}
        </>
      }
    >
      {!canChange ? (
        <p className="text-[14px] text-quiet">Only the province can change this.</p>
      ) : post.office ? (
        <OfficeButtons post={post} />
      ) : post.shown ? (
        <NeighborButtons post={post} isStopped={isStopped} onAsk={onAsk} />
      ) : (
        <ShowHide surface="feed" id={post.id} shown={false} about={post.body} />
      )}
    </Item>
  )
}

/** The most harmful first: somebody's number is public until the office has looked. */
const WHY: Record<StopReason, string> = {
  private: 'shows a name, number or home',
  hurtful: 'insults or threats',
  untrue: 'not true',
  unrelated: 'not about safety',
}
const WORST_FIRST = Object.keys(WHY) as StopReason[]

function byHarm(a: Post, b: Post): number {
  const rank = ({ flaggedAs }: Post) => {
    const worst = WORST_FIRST.findIndex((why) => flaggedAs[why] !== undefined)
    return worst === -1 ? WORST_FIRST.length : worst
  }
  return rank(a) - rank(b) || b.flags - a.flags || b.postedAt - a.postedAt
}

/** "3 citizens flagged this: not true (2), insults or threats". */
function flagLine({ flags, flaggedAs }: Post): string {
  const why = WORST_FIRST.flatMap((reason) => {
    const many = flaggedAs[reason]
    if (!many) return []
    return many > 1 ? `${WHY[reason]} (${String(many)})` : WHY[reason]
  })
  return [`${count(flags, 'citizen')} flagged this`, why.join(', ')].filter(Boolean).join(': ')
}

function StoppedRow({ one }: { one: Stopped }) {
  const [busy, run] = useAction()
  const where = one.townId === 'province' ? 'every town' : townName(one.townId)
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-4">
      <div className="min-w-0 flex-1">
        <p className="break-words font-semibold">Wrote: “{one.lastWords}”</p>
        <p className="text-[14px] text-quiet">
          Stopped in {where} by {one.office}: {WHY[one.why]}.{' '}
          {one.until ? `Until ${clockDay(one.until)}.` : 'Until somebody allows it.'}
        </p>
      </div>
      <Button
        busy={busy}
        aria-label={`Let them post again: ${one.lastWords}`}
        onClick={() => {
          void run(() => allowPosting(one.postId, one.townId), 'They can post again.')
        }}
      >
        Let them post again
      </Button>
    </li>
  )
}

function Part({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-6">
      <h2 className="text-[17px] font-bold">{title}</h2>
      {hint && <p className="text-[14px] text-quiet">{hint}</p>}
      <ul className="mt-3 space-y-3">{children}</ul>
    </section>
  )
}

/** The window that is open, about the post as it stands now. */
function Window({
  asking,
  posts,
  mine,
  onClose,
}: {
  asking: Asking
  posts: readonly Post[]
  mine: (post: Post) => boolean
  onClose: () => void
}) {
  if (asking.kind === 'write') return <WriteDialog onClose={onClose} />
  const post = posts.find(({ id }) => id === asking.post.id) ?? asking.post
  if (asking.kind === 'verdict') return <VerdictDialog post={post} onClose={onClose} />
  const theirs = posts.filter((one) => one.shown && one.author === post.author && mine(one))
  return <StopDialog post={post} theirs={theirs} onClose={onClose} />
}

/** What neighbors tell each other, and what the office has to say about it. */
export function Posts() {
  const { shown, hidden, stopped, ready, canChange } = useCommunity()
  const now = useNow(60_000)
  const [asking, setAsking] = useState<Asking>()
  const close = useCallback(() => {
    setAsking(undefined)
  }, [])
  const stillStopped = stopped.filter(({ until }) => until === null || until > now)
  const row = (post: Post) => (
    <PostRow
      key={post.id}
      post={post}
      canChange={canChange(post)}
      isStopped={stillStopped.some(
        ({ author, townId }) =>
          author === post.author && [post.townId, WHOLE_PROVINCE].includes(townId),
      )}
      onAsk={setAsking}
    />
  )
  const flagged = shown.filter((post) => post.isFlagged).sort(byHarm)
  const others = shown.filter((post) => !post.isFlagged)
  const mayAllow = stillStopped.filter(canChange)
  return (
    <>
      <Button
        look="act"
        onClick={() => {
          setAsking({ kind: 'write' })
        }}
      >
        <PencilLine size={18} aria-hidden="true" /> Write in the feed
      </Button>
      {ready && shown.length + hidden.length === 0 && <Nothing title="No community posts yet." />}
      {flagged.length > 0 && (
        <Part title="Citizens flagged these" hint="Look at them first. Can they stay?">
          {flagged.map(row)}
        </Part>
      )}
      {others.length > 0 && <Part title="In the feed now">{others.map(row)}</Part>}
      {mayAllow.length > 0 && (
        <Part title="May not post now" hint="They can still send reports.">
          {mayAllow.map((one) => (
            <StoppedRow key={one.id} one={one} />
          ))}
        </Part>
      )}
      {hidden.length > 0 && <Part title="Hidden">{hidden.map(row)}</Part>}
      {asking && (
        <Window asking={asking} posts={[...shown, ...hidden]} mine={canChange} onClose={close} />
      )}
    </>
  )
}
