import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { MessagesSquare, Send } from 'lucide-react'
import {
  isRightFor,
  MAX_TALK_WORDS,
  WORDS_TO_ALL,
  type WordsToAll,
} from '@bantayog/shared-validators'
import { countWaiting, writeToWaiting } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useRead } from '../../data/useRead'
import { isWorking, type Incident } from '../../lib/incidents'
import { TOWNS, townName } from '../../lib/scope'
import { count, placeLine, typeName } from '../../lib/words'
import type { IdempotencyKey, SayToAll, WrittenToAll } from '../../services/callables'
import { useAction, useNotices } from '../../ui/Notices'
import { Button, Dialog, DialogButtons, Select, TextArea, Tick } from '../../ui/ui'

const READY = Object.entries(WORDS_TO_ALL) as [WordsToAll, { en: string }][]

/** Open, and nobody is on the way. The server looks again before it writes. */
function useWaiting(townId: string | undefined): Incident[] {
  const { incidents, around } = useLive()
  return incidents.filter(
    (one) =>
      (!townId || one.townId === townId) &&
      one.status !== 'resolved' &&
      !around(one.id).teams.some(isWorking),
  )
}

/** Ready words stay in the language of each phone. Your own go out as they are. */
function ChooseWords({ say, onChange }: { say: SayToAll; onChange: (say: SayToAll) => void }) {
  const chosen = 'ready' in say ? say.ready : undefined
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-[14px] font-semibold text-soft">
          What do you want to say? They see it in their own language.
        </legend>
        {READY.map(([ready, { en }]) => (
          <label
            key={ready}
            className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 ${
              chosen === ready ? 'border-info bg-info/10' : 'border-line'
            }`}
          >
            <Tick
              type="radio"
              name="words-to-all"
              checked={chosen === ready}
              onChange={() => {
                onChange({ ready })
              }}
            />
            {en}
          </label>
        ))}
      </fieldset>
      {chosen === 'needed' && (
        <p className="font-semibold">
          They answer with one press. Above the list you see who still needs help, who needs no
          help, and who did not answer.
        </p>
      )}
      <TextArea
        label="Or write it yourself, in the words they use"
        rows={2}
        maxLength={MAX_TALK_WORDS}
        value={'words' in say ? say.words : ''}
        onChange={(event) => {
          onChange({ words: event.target.value })
        }}
      />
    </>
  )
}

type Groups = WrittenToAll['groups']
const isFor = (say: SayToAll, { types }: Groups[number]) =>
  'words' in say || isRightFor(say.ready, types)
const sumOf = (groups: Groups) => groups.reduce((sum, { people }) => sum + people, 0)

/** "Fire 2, Flood 5". Somebody who reported two things counts under both. */
function kindsOf(groups: Groups): string {
  const each = new Map<string, number>()
  for (const { types, people } of groups) {
    for (const type of types) each.set(type, (each.get(type) ?? 0) + people)
  }
  return [...each]
    .map(([type, n]) => `${typeName(type)} ${String(n)}`)
    .sort()
    .join(', ')
}

/** They wait too, and only a call reaches them. */
function CallThem({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { incidents } = useLive()
  if (ids.length === 0) return null
  return (
    <div className="rounded-lg border border-warn/50 bg-warn/10 px-3 py-2">
      <p className="font-semibold">
        {ids.length === 1
          ? '1 person called and cannot read it. Call them back:'
          : `${String(ids.length)} people called and cannot read it. Call them back:`}
      </p>
      <ul>
        {ids.map((id) => {
          const incident = incidents.find((one) => one.id === id)
          return (
            <li key={id}>
              <Link
                to={`/incidents/${id}`}
                onClick={onClose}
                className="inline-flex min-h-11 items-center font-semibold text-info underline"
              >
                {incident ? `${typeName(incident.type)}, ${placeLine(incident)}` : 'Open it'}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function getsLine(gets: Groups, all: number): string {
  if (all === 0) return 'Nobody waits here.'
  const sum = sumOf(gets)
  if (sum === 0) return 'Nobody here gets it.'
  return `${count(sum, 'person', 'people')} ${sum === 1 ? 'gets' : 'get'} it: ${kindsOf(gets)}.`
}

function WhoGetsIt({
  counted,
  failing,
  say,
  onClose,
}: {
  counted: WrittenToAll | undefined
  failing: boolean
  say: SayToAll
  onClose: () => void
}) {
  if (!counted) {
    return (
      <p role="status" className="text-soft">
        {failing ? 'We cannot count them right now. Trying again…' : 'Counting who waits…'}
      </p>
    )
  }
  const { groups, called } = counted
  const gets = groups.filter((group) => isFor(say, group))
  const left = groups.filter((group) => !isFor(say, group))
  return (
    <div className="space-y-2">
      <div role="status">
        <p>
          <strong>{getsLine(gets, groups.length + called.length)}</strong>{' '}
          {gets.length > 0 && (
            <span className="text-soft">Their report is open and no team was sent yet.</span>
          )}
        </p>
        {left.length > 0 && (
          <p className="mt-1 font-semibold text-warn">
            {count(sumOf(left), 'person', 'people')} {sumOf(left) === 1 ? 'does' : 'do'} not get it:{' '}
            {kindsOf(left)}. These words can be dangerous for them.
          </p>
        )}
      </div>
      <CallThem ids={called} onClose={onClose} />
    </div>
  )
}

/** "Lag-on (3)", and how many reports do not say where they are. */
function placesOf(waiting: Incident[]) {
  const each = new Map<string, number>()
  for (const { barangay } of waiting) each.set(barangay, (each.get(barangay) ?? 0) + 1)
  const unknown = each.get('') ?? 0
  each.delete('')
  return { unknown, places: [...each].sort(([a], [b]) => a.localeCompare(b)) }
}

const ALL = ''

interface Who {
  townId: string
  /** Not there: the whole town. */
  barangay?: string
}

function Where({
  fixed,
  who: { townId, barangay = ALL },
  onChange,
}: {
  fixed: string | undefined
  who: Who
  onChange: (who: Who) => void
}) {
  const everywhere = useWaiting(undefined)
  const towns = TOWNS.filter(({ id }) => everywhere.some((one) => one.townId === id))
  const { places, unknown } = placesOf(everywhere.filter((one) => one.townId === townId))
  return (
    <>
      {!fixed && (
        <Select
          label="Town"
          value={townId}
          onChange={(next) => {
            onChange({ townId: next })
          }}
          options={towns.map(({ id, label }) => ({ value: id, label }))}
        />
      )}
      <Select
        label="Where"
        value={barangay}
        onChange={(next) => {
          onChange({ townId, ...(next !== ALL && { barangay: next }) })
        }}
        options={[
          { value: ALL, label: `All of ${townName(townId)}` },
          ...places.map(([name, n]) => ({
            value: name,
            label: `${name} (${count(n, 'incident')})`,
          })),
        ]}
      />
      {barangay !== ALL && unknown > 0 && (
        <p className="text-[14px] text-warn">
          {unknown === 1
            ? '1 incident does not say the barangay. They do not get it.'
            : `${String(unknown)} incidents do not say the barangay. They do not get it.`}
        </p>
      )}
    </>
  )
}

/** Says plainly who did not get it, and never writes to anybody twice. */
function useSend(onClose: () => void) {
  const notices = useNotices()
  const [busy, run] = useAction()
  const tried = useRef<{ what: string; key: IdempotencyKey } | null>(null)
  const send = (who: Who, say: SayToAll) => {
    const what = JSON.stringify([who, say])
    // The same message again: whoever has it already does not get it twice.
    if (tried.current?.what !== what) tried.current = { what, key: crypto.randomUUID() }
    const { key } = tried.current
    void run(async () => {
      const { people, silent, missed } = await writeToWaiting({ ...who, say }, key)
      if (missed > 0) {
        notices.warned(
          `${count(missed, 'person', 'people')} did not get it. Press Send again. Nobody gets it twice.`,
        )
        return
      }
      const sent = `Sent to ${count(people, 'person', 'people')}.`
      if (silent === 0) notices.done(sent)
      else {
        notices.warned(
          `${sent} ${count(silent, 'phone')} did not ring. They see it when they open the app.`,
        )
      }
      onClose()
    })
  }
  return { busy, send }
}

/** How many would get these words now. Undefined while it is not known. */
function useCounted(who: Who, say: SayToAll) {
  const { townId, barangay = ALL } = who
  const { value: counted, failing } = useRead(townId && `waiting:${townId}:${barangay}`, () =>
    countWaiting(who),
  )
  const people = counted && sumOf(counted.groups.filter((group) => isFor(say, group)))
  return { counted, failing, people }
}

function WriteDialog({
  townId: fixed,
  onClose,
}: {
  townId?: string | undefined
  onClose: () => void
}) {
  const { busy, send } = useSend(onClose)
  const [first] = useWaiting(undefined)
  const [who, setWho] = useState<Who>({ townId: fixed ?? first?.townId ?? '' })
  const [say, setSay] = useState<SayToAll>({ words: '' })
  const { counted, failing, people } = useCounted(who, say)
  const isEmpty = 'words' in say && say.words.trim() === ''

  return (
    <Dialog title="Write to everyone who is waiting" isKept={!isEmpty} onClose={onClose}>
      <div className="space-y-4">
        <Where {...{ fixed, who, onChange: setWho }} />
        <ChooseWords say={say} onChange={setSay} />
        <WhoGetsIt {...{ counted, failing, say, onClose }} />
        <p className="text-[14px] text-soft">
          Every incident stays where it is. What people wrote to you still waits for an answer.
        </p>
      </div>
      <DialogButtons missing={isEmpty && 'Choose what to say, or write it.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={isEmpty || !people}
          onClick={() => {
            send(who, say)
          }}
        >
          <Send size={18} aria-hidden="true" />
          {people === undefined ? 'Send' : `Send to ${count(people, 'person', 'people')}`}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/** Writing to one person is on their incident. This is for when there are too many. */
const MANY = 3

export function WriteToWaiting({ townId }: { townId: string | undefined }) {
  const [isOpen, setIsOpen] = useState(false)
  const waiting = useWaiting(townId)
  return (
    <>
      {waiting.length >= MANY && (
        <Button
          className="flex-1"
          onClick={() => {
            setIsOpen(true)
          }}
        >
          <MessagesSquare size={18} className="shrink-0" aria-hidden="true" /> Write to all waiting
        </Button>
      )}
      {isOpen && (
        <WriteDialog
          townId={townId}
          onClose={() => {
            setIsOpen(false)
          }}
        />
      )}
    </>
  )
}
