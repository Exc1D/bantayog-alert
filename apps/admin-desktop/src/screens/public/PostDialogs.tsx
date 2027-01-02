import { useState } from 'react'
import { MAX_POST_WORDS, MAX_VERDICT_WORDS, WHOLE_PROVINCE } from '@bantayog/shared-validators'
import type { StopReason } from '@bantayog/shared-validators'
import { judgePost, postAsOffice, showToCitizens, stopPosting } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import type { Post } from '../../data/useCommunity'
import { TOWNS, townName } from '../../lib/scope'
import { count } from '../../lib/words'
import { Options } from '../../ui/Options'
import { Button, Dialog, DialogButtons, Select, TextArea, TickRow } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'

const EVERYWHERE = { value: WHOLE_PROVINCE, label: 'Every town in the province' }

/** News from the office in the feed. Nobody's phone rings, and the window says so. */
export function WriteDialog({ onClose }: { onClose: () => void }) {
  const { scope } = useLive()
  const [where, setWhere] = useState(scope.level === 'town' ? scope.townId : WHOLE_PROVINCE)
  const [words, setWords] = useState('')
  const [isPinned, setIsPinned] = useState(false)
  const { act, busy } = useWindow(onClose, null)
  const isTooShort = words.trim().length < 3
  return (
    <Dialog title="Write in the community feed" onClose={onClose}>
      <div className="space-y-4">
        {scope.level === 'province' && (
          <Select
            label="Who sees it?"
            value={where}
            onChange={setWhere}
            options={[EVERYWHERE, ...TOWNS.map(({ id, label }) => ({ value: id, label }))]}
          />
        )}
        <TextArea
          label="What do people have to know?"
          placeholder="Relief goods at the covered court from 2 to 5 PM. Bring one ID per family."
          rows={4}
          maxLength={MAX_POST_WORDS}
          value={words}
          onChange={(event) => {
            setWords(event.target.value)
          }}
        />
        <TickRow
          label="Keep it at the top until we take it down"
          checked={isPinned}
          onChange={() => {
            setIsPinned(!isPinned)
          }}
        />
        <p className="text-[14px] text-soft">
          Phones do not ring for this. If people are in danger, use “Warn the public”.
        </p>
      </div>
      <DialogButtons missing={isTooShort && 'Write what people have to know.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={isTooShort}
          onClick={() => {
            void act(
              () => postAsOffice({ where, words: words.trim(), isPinned }),
              where === WHOLE_PROVINCE
                ? 'Everybody in the province can read it now.'
                : `Everybody in ${townName(where)} can read it now.`,
            )
          }}
        >
          Post it
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/** Hiding a rumour leaves those who read it in the dark. Saying what is true helps them. */
export function VerdictDialog({ post, onClose }: { post: Post; onClose: () => void }) {
  const [answer, setAnswer] = useState<'true' | 'false' | undefined>(
    post.verdict && (post.verdict.isTrue ? 'true' : 'false'),
  )
  const [words, setWords] = useState(post.verdict?.words ?? '')
  const { act, busy, isOver } = useWindow(onClose, post.shown ? null : 'The post was just hidden.')
  const isTrue = answer === 'true'
  const missing = !answer
    ? 'Choose one.'
    : !isTrue && words.trim().length < 3
      ? 'Write what is true.'
      : undefined
  if (isOver) return null
  return (
    <Dialog title="Is this post true?" onClose={onClose}>
      <p className="mb-4 whitespace-pre-wrap break-words text-soft">“{post.body}”</p>
      <div className="space-y-4">
        <Options
          name="Everybody sees your answer on the post."
          options={[
            { value: 'true', label: 'It is true', hint: 'You checked it.' },
            { value: 'false', label: 'It is not true' },
          ]}
          value={answer}
          onChange={setAnswer}
        />
        <TextArea
          label={isTrue ? 'Anything to add? (optional)' : 'What is true?'}
          placeholder="The bridge is open. Only the left side is closed."
          rows={3}
          maxLength={MAX_VERDICT_WORDS}
          value={words}
          onChange={(event) => {
            setWords(event.target.value)
          }}
        />
      </div>
      <DialogButtons missing={missing}>
        {post.verdict && (
          <Button
            look="bare"
            busy={busy}
            className="sm:mr-auto"
            onClick={() => {
              void act(() => judgePost(post.id, { kind: 'no_verdict' }), 'Your answer is gone.')
            }}
          >
            Take my answer away
          </Button>
        )}
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={missing !== undefined}
          onClick={() => {
            void act(
              () => judgePost(post.id, { kind: 'verdict', isTrue, words: words.trim() }),
              'Everybody sees it on the post now.',
            )
          }}
        >
          Say it
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/** The most harmful first. It is also the one to start with when two were given as often. */
const WHY: { value: StopReason; label: string }[] = [
  { value: 'private', label: 'They show somebody’s name, number or home' },
  { value: 'hurtful', label: 'They insult or threaten people' },
  { value: 'untrue', label: 'What they post is not true' },
  { value: 'unrelated', label: 'It is not about safety here, like selling things' },
]

/** What most citizens said. The office can still choose another. */
const mostFlagged = ({ flaggedAs }: Post): StopReason | undefined =>
  WHY.map(({ value }) => value)
    .filter((why) => flaggedAs[why] !== undefined)
    .sort((a, b) => (flaggedAs[b] ?? 0) - (flaggedAs[a] ?? 0))[0]

const HOW_LONG = [
  { value: '1', label: 'For a day' },
  { value: '7', label: 'For a week' },
  { value: 'always', label: 'Until we allow it again' },
]

/** They may still report and read everything: nobody may be cut off from help. */
export function StopDialog({
  post,
  theirs,
  onClose,
}: {
  post: Post
  /** Everything of theirs that citizens see now. */
  theirs: Post[]
  onClose: () => void
}) {
  const { scope } = useLive()
  const [why, setWhy] = useState(() => mostFlagged(post))
  const [howLong, setHowLong] = useState('1')
  const [hides, setHides] = useState(true)
  const { act, busy } = useWindow(onClose, null)
  // To hide the rumour would also hide what is true from everybody who read it.
  const answered = theirs.filter(({ verdict }) => verdict?.isTrue === false)
  const toHide = theirs.filter((one) => !answered.includes(one))
  const stop = async () => {
    if (!why) return
    const days = howLong === '1' ? 1 : howLong === '7' ? 7 : null
    await stopPosting(post.id, { why, days })
    // One at a time: the server allows 60 changes a minute.
    if (hides) for (const { id } of toHide) await showToCitizens('feed', id, false)
  }
  return (
    <Dialog title="Stop this person from posting?" onClose={onClose}>
      <p className="mb-4 whitespace-pre-wrap break-words text-soft">“{post.body}”</p>
      <div className="space-y-4">
        <Options
          name="Why? They are told when they try to post."
          options={WHY}
          value={why}
          onChange={setWhy}
        />
        <Select label="For how long?" value={howLong} onChange={setHowLong} options={HOW_LONG} />
        {toHide.length > 0 && (
          <TickRow
            label={`Also hide what they posted (${count(toHide.length, 'post')})`}
            checked={hides}
            onChange={() => {
              setHides(!hides)
            }}
          />
        )}
        {answered.length > 0 && (
          <p className="text-[14px] text-soft">
            {count(answered.length, 'post')} that you called not true: citizens keep seeing it, with
            what is true.
          </p>
        )}
        <p className="text-[14px] text-soft">
          They cannot post in {scope.level === 'town' ? townName(scope.townId) : 'any town'}. They
          can still send reports, call for help and read everything.
        </p>
      </div>
      <DialogButtons missing={!why && 'Choose why.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="stop"
          busy={busy}
          disabled={!why}
          onClick={() => {
            void act(stop, 'They cannot post for now.')
          }}
        >
          Stop them
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
