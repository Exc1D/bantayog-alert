import { useId, useMemo, useState, type ReactNode } from 'react'
import { AlertTriangle, Eye } from 'lucide-react'
import { READY_ASKS, type ReadyAsk } from '@bantayog/shared-validators'
import { askTeam } from '../../data/actions'
import { useNow } from '../../data/useNow'
import { isPhotoComing, isUnanswered, type Ask, type TeamPhoto } from '../../lib/asks'
import type { Choice, Incident, Responder } from '../../lib/incidents'
import { ago } from '../../lib/words'
import { useNotices } from '../../ui/Notices'
import { Button, Dialog, DialogButtons, Field, Tick } from '../../ui/ui'
import { Spot } from '../../ui/Spot'
import { useWindow } from '../../ui/useWindow'
import { useLive } from '../../data/LiveData'
import { CallResponder } from './CallResponder'
import { ChooseTeam, useChoices } from './ChooseTeam'
import { TeamPhotos } from './TeamPhotos'
import { usePicked } from './usePicked'

type To = Parameters<typeof askTeam>[0]
type Own = 'yes_no' | 'task'
type Picked = ReadyAsk | Own

const OWN: Record<Own, { label: string; field: string; placeholder: string }> = {
  yes_no: {
    ...{ label: 'My own question', field: 'What do you want to know?' },
    placeholder: 'Is the school gate open?',
  },
  task: {
    ...{ label: 'Something to do', field: 'What should they do?' },
    placeholder: 'Close the road at the bridge.',
  },
}
const isOwn = (picked: Picked | null): picked is Own => picked === 'yes_no' || picked === 'task'

function Option({
  picked,
  onPick,
  children,
}: {
  picked: boolean
  onPick: () => void
  children: ReactNode
}) {
  const id = useId()
  return (
    <label
      htmlFor={id}
      className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 ${picked ? 'border-info bg-info/10' : 'border-line hover:bg-raised'}`}
    >
      <Tick id={id} type="radio" checked={picked} onChange={onPick} />
      <span className="font-semibold">{children}</span>
    </label>
  )
}

interface Question {
  picked: Picked | null
  words: string
}
const NONE: Question = { picked: null, words: '' }

function missingIn({ picked, words }: Question): string | false {
  if (!picked) return 'Choose what to ask.'
  return isOwn(picked) && words.trim() === '' && 'Write it first.'
}

const toServer = ({ picked, words }: Question) =>
  isOwn(picked) ? { words: words.trim(), kind: picked } : { ready: picked ?? 'road' }

function ChooseQuestion({
  ready,
  question,
  onChange,
}: {
  ready: ReadyAsk[]
  question: Question
  onChange: (question: Question) => void
}) {
  const { picked, words } = question
  const pick = (next: Picked) => () => {
    onChange({ picked: next, words })
  }
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-[14px] text-soft">
        They answer with one tap. What do you want to know?
      </legend>
      {ready.map((one) => (
        <Option key={one} picked={picked === one} onPick={pick(one)}>
          {READY_ASKS[one].en}
        </Option>
      ))}
      {(['yes_no', 'task'] as const).map((own) => (
        <Option key={own} picked={picked === own} onPick={pick(own)}>
          {OWN[own].label}
        </Option>
      ))}
      {isOwn(picked) && (
        <Field
          label={OWN[picked].field}
          hint={
            picked === 'yes_no'
              ? 'Ask so that they can say yes or no. They get your words as you write them.'
              : 'They tell you when they start, and when it is done.'
          }
          placeholder={OWN[picked].placeholder}
          autoComplete="off"
          maxLength={200}
          value={words}
          onChange={(e) => {
            onChange({ picked, words: e.target.value })
          }}
        />
      )}
    </fieldset>
  )
}

/** Asks, and says so when their phone stayed silent. */
function useAsking(onClose: () => void, over: string | null) {
  const notices = useNotices()
  const { act, ...rest } = useWindow(onClose, over)
  const ask = (to: To, name: string, question: Question) => {
    let hasRung = true
    void act(async () => {
      hasRung = (await askTeam(to, toServer(question))).hasRung
    }).then((ok) => {
      if (!ok) return
      if (hasRung) notices.done(`${name} was asked. The answer comes here.`)
      else notices.waiting(`${name} was asked, but their phone did not ring. Call them.`)
    })
  }
  return { ask, ...rest }
}

interface AskDialogProps {
  to: To
  name: string
  ready: ReadyAsk[]
  /** What they were asked before. */
  last: Ask | undefined
  over: string | null
  onClose: () => void
}

export function AskDialog({ to, name, ready, last, over, onClose }: AskDialogProps) {
  const [question, setQuestion] = useState(NONE)
  const { ask, busy, isOver } = useAsking(onClose, over)
  const missing = missingIn(question)
  if (isOver) return null
  return (
    <Dialog title={`Ask ${name}`} onClose={onClose}>
      <ChooseQuestion ready={ready} question={question} onChange={setQuestion} />
      {last && !last.answer && (
        <p className="mt-3 text-[14px] text-warn">
          They have not answered “{last.words}” yet. A new question takes its place.
        </p>
      )}
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={missing !== false}
          onClick={() => {
            ask(to, name, question)
          }}
        >
          Ask {name}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

interface AskLineProps {
  ask: Ask
  photos: TeamPhoto[]
}

/** What they were asked, and what came back. */
export const AskLine = (props: AskLineProps) => (
  <Spot id={props.ask.id}>
    <AskWords {...props} />
  </Spot>
)

function AskWords({ ask, photos }: AskLineProps) {
  const now = useNow(10_000)
  const { answer } = ask
  if (isUnanswered(ask, now)) {
    return (
      <p className="mt-2 flex items-center gap-2 rounded-lg bg-warn/15 px-3 py-2 font-semibold text-warn">
        <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
        <span>
          No answer to “{ask.words}”, asked {ago(ask.at, now)}. Call them.
        </span>
      </p>
    )
  }
  return (
    <p className="mt-2 rounded-lg bg-info/10 px-3 py-2 text-[15px]" role="status">
      You asked: “{ask.words}”{' '}
      {answer ? <strong>{answer.text}</strong> : <span className="text-soft">Waiting…</span>}{' '}
      <span className="text-[13px] text-quiet">{ago(answer?.at ?? ask.at, now)}</span>
      {isPhotoComing(ask, photos) && (
        <span className="block text-[14px] text-soft">
          The photo is on its way. That can take a while without good signal.
        </span>
      )}
    </p>
  )
}

const NEARBY: ReadyAsk[] = ['see', 'photo', 'road', 'water', 'people']
type About = Pick<Incident, 'id' | 'type' | 'place' | 'doubt' | 'townId' | 'partial'>

/** Anybody has eyes, so here the agency does not count. Whoever did not answer comes last. */
const byDistance = (a: Choice, b: Choice) =>
  Number(a.before !== undefined) - Number(b.before !== undefined) ||
  (a.km ?? Infinity) - (b.km ?? Infinity) ||
  0

function NearbyDialog({ incident, onClose }: { incident: About; onClose: () => void }) {
  const { choices: best, located, names } = useChoices(incident)
  const choices = useMemo(() => [...best].sort(byDistance), [best])
  const { picked, pick, paused } = usePicked(choices, located)
  const [question, setQuestion] = useState<Question>({ ...NONE, picked: 'see' })
  const { ask, busy } = useAsking(onClose, null)
  const uid = picked[0]
  const missing = !uid ? 'Choose who to ask.' : missingIn(question)
  return (
    <Dialog title="Ask someone nearby to look" onClose={onClose}>
      {choices.length === 0 ? (
        <p className="font-semibold">Nobody is free and on duty right now.</p>
      ) : (
        <div className="space-y-4">
          <p className="text-soft">
            This does not send them. They tell you what they see from where they are.
          </p>
          <ChooseTeam choices={choices} located={located} picked={picked} onPick={pick} one />
          <ChooseQuestion ready={NEARBY} question={question} onChange={setQuestion} />
        </div>
      )}
      <DialogButtons missing={choices.length > 0 && missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          paused={paused}
          disabled={missing !== false}
          onClick={() => {
            if (uid) ask({ responderUid: uid, reportId: incident.id }, names([uid]), question)
          }}
        >
          {uid ? `Ask ${names([uid])}` : 'Choose someone'}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/** Before anybody is sent: is it real, and how bad is it? */
export function AskNearby({ incident }: { incident: About }) {
  const [isAsking, setIsAsking] = useState(false)
  return (
    <>
      <Button
        onClick={() => {
          setIsAsking(true)
        }}
      >
        <Eye size={18} aria-hidden="true" /> Ask someone nearby to look
      </Button>
      {isAsking && (
        <NearbyDialog
          incident={incident}
          onClose={() => {
            setIsAsking(false)
          }}
        />
      )}
    </>
  )
}

function Eyes({
  responder,
  incidentId,
  isSent,
}: {
  responder: Responder
  incidentId: string
  isSent: boolean
}) {
  const { ask, name } = responder
  const photos = responder.photos.filter((photo) => photo.incidentId === incidentId)
  return (
    <li className="rounded-xl border border-line bg-base p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <span className="font-bold">{name}</span>{' '}
          <span className="text-[14px] text-soft">
            {isSent ? 'was asked to look before they were sent' : 'was asked to look, not sent'}
          </span>
        </p>
        <CallResponder responder={responder} />
      </div>
      {ask?.incidentId === incidentId && <AskLine ask={ask} photos={photos} />}
      <TeamPhotos photos={photos} name={name} />
    </li>
  )
}

/** People who are not on this incident, and told or showed the office what they see. */
export function EyesNearby({ incidentId }: { incidentId: string }) {
  const { responders, teamsOn } = useLive()
  const sent = new Set(teamsOn(incidentId).map(({ responderUid }) => responderUid))
  const eyes = responders.filter(
    ({ uid, ask, photos }) =>
      // Whoever is on the way now is asked, and called, as a team.
      (ask?.incidentId === incidentId && (ask.answer !== undefined || !sent.has(uid))) ||
      photos.some((photo) => photo.incidentId === incidentId),
  )
  if (eyes.length === 0) return null
  return (
    <section aria-label="Eyes nearby">
      <h2 className="mb-2 text-[17px] font-bold">Eyes nearby</h2>
      <ul className="space-y-2">
        {eyes.map((responder) => (
          <Eyes
            key={responder.uid}
            responder={responder}
            incidentId={incidentId}
            isSent={sent.has(responder.uid)}
          />
        ))}
      </ul>
    </section>
  )
}
