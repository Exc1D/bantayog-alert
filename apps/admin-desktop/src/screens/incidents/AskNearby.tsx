import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, Eye } from 'lucide-react'
import { READY_ASKS, type ReadyAsk } from '@bantayog/shared-validators'
import { askNearby } from '../../data/actions'
import { useNow } from '../../data/useNow'
import {
  asksAbout,
  isPhotoComing,
  isPhotoLate,
  isUnanswered,
  type Ask,
  type TeamPhoto,
} from '../../lib/asks'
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

type Picked = ReadyAsk | 'own'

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

function missingIn({ picked, words }: Question): string | false {
  if (!picked) return 'Choose what to ask.'
  return picked === 'own' && words.trim() === '' && 'Write it first.'
}

const toServer = ({ picked, words }: Question) =>
  picked === 'own' || !picked ? { words: words.trim() } : { ready: picked }

/** It opens at the bottom of the window, so the page and the keyboard go there. */
function OwnQuestion({ words, onChange }: { words: string; onChange: (words: string) => void }) {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    field.current?.focus()
    field.current?.scrollIntoView({ block: 'center' })
  }, [])
  return (
    <Field
      ref={field}
      label="What do you want to know?"
      hint="Ask so that they can say yes or no. They get your words as you write them."
      placeholder="Is the school gate open?"
      autoComplete="off"
      maxLength={200}
      value={words}
      onChange={(e) => {
        onChange(e.target.value)
      }}
    />
  )
}

function ChooseQuestion({
  question: { picked, words },
  onChange,
}: {
  question: Question
  onChange: (question: Question) => void
}) {
  const pick = (next: Picked) => () => {
    onChange({ picked: next, words })
  }
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-[14px] text-soft">
        They answer with one tap. What do you want to know?
      </legend>
      {NEARBY.map((one) => (
        <Option key={one} picked={picked === one} onPick={pick(one)}>
          {READY_ASKS[one].en}
        </Option>
      ))}
      <Option picked={picked === 'own'} onPick={pick('own')}>
        My own question
      </Option>
      {picked === 'own' && (
        <OwnQuestion
          words={words}
          onChange={(next) => {
            onChange({ picked, words: next })
          }}
        />
      )}
    </fieldset>
  )
}

/** Asks, and says so when their phone stayed silent. */
function useAsking(incidentId: string, onClose: () => void) {
  const notices = useNotices()
  const { act, busy } = useWindow(onClose, null)
  const ask = (uid: string, name: string, question: Question) => {
    let hasRung = true
    void act(async () => {
      hasRung = (await askNearby(uid, incidentId, toServer(question))).hasRung
    }).then((ok) => {
      if (!ok) return
      if (hasRung) notices.done(`${name} was asked. The answer comes here.`)
      else notices.waiting(`${name} was asked, but their phone did not ring. Call them.`)
    })
  }
  return { ask, busy }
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

function CallThem({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 flex items-center gap-2 rounded-lg bg-warn/15 px-3 py-2 font-semibold text-warn">
      <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

/** Why waiting is of no use any more. */
function callWhy(ask: Ask, photos: TeamPhoto[], now: number): string | null {
  const silent = ask.noRing && !ask.answer ? 'Their phone did not ring.' : null
  if (isUnanswered(ask, now)) {
    return [`No answer to “${ask.words}”, asked ${ago(ask.at, now)}.`, silent]
      .filter(Boolean)
      .join(' ')
  }
  if (silent) return silent
  return isPhotoLate(ask, photos, now) ? 'The photo has not arrived.' : null
}

function AskWords({ ask, photos }: AskLineProps) {
  const now = useNow(10_000)
  const { answer } = ask
  const why = callWhy(ask, photos, now)
  return (
    <>
      {!isUnanswered(ask, now) && (
        <p className="mt-2 rounded-lg bg-info/10 px-3 py-2 text-[15px]" role="status">
          You asked: “{ask.words}”{' '}
          {answer ? <strong>{answer.text}</strong> : <span className="text-soft">Waiting…</span>}{' '}
          <span className="text-[13px] text-quiet">{ago(answer?.at ?? ask.at, now)}</span>
          {!why && isPhotoComing(ask, photos) && (
            <span className="block text-[14px] text-soft">
              The photo is on its way. That can take a while without good signal.
            </span>
          )}
        </p>
      )}
      {why && <CallThem>{why} Call them.</CallThem>}
    </>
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
  const [question, setQuestion] = useState<Question>({ picked: 'see', words: '' })
  const { ask, busy } = useAsking(incident.id, onClose)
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
          <ChooseQuestion question={question} onChange={setQuestion} />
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
            if (uid) ask(uid, names([uid]), question)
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
  const now = useNow()
  const earlier = asksAbout(responder, incidentId).filter((one) => one !== ask)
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
      {earlier.map((one) => (
        <p key={one.id} className="mt-2 px-3 text-[14px] text-soft">
          Earlier: “{one.words}” <strong className="text-ink">{one.answer?.text}</strong>{' '}
          <span className="text-[13px] text-quiet">{ago(one.answer?.at ?? one.at, now)}</span>
        </p>
      ))}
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
    (one) =>
      // Whoever is on the way now is asked, and called, as a team.
      asksAbout(one, incidentId).some(({ answer }) => answer !== undefined || !sent.has(one.uid)) ||
      one.photos.some((photo) => photo.incidentId === incidentId),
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
