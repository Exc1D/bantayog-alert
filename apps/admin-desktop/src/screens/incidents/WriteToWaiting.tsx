import { useRef, useState } from 'react'
import { MessagesSquare, Send } from 'lucide-react'
import { MAX_TALK_WORDS, WORDS_TO_ALL, type WordsToAll } from '@bantayog/shared-validators'
import { countWaiting, writeToWaiting } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useRead } from '../../data/useRead'
import { isWorking, type Incident } from '../../lib/incidents'
import { TOWNS, townName } from '../../lib/scope'
import { count } from '../../lib/words'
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

function Who({ counted, failing }: { counted: WrittenToAll | undefined; failing: boolean }) {
  if (!counted) {
    return (
      <p role="status" className="text-soft">
        {failing ? 'We cannot count them right now. Trying again…' : 'Counting who waits…'}
      </p>
    )
  }
  return (
    <p role="status">
      <strong>
        {counted.people === 0
          ? 'Nobody waits here.'
          : `${count(counted.people, 'person', 'people')} get it.`}
      </strong>{' '}
      <span className="text-soft">
        Their report is open and no team was sent yet.
        {counted.noApp > 0 &&
          ` ${count(counted.noApp, 'report')} came by phone call. Those people cannot read it.`}
      </span>
    </p>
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

function WriteDialog({
  townId: fixed,
  onClose,
}: {
  townId?: string | undefined
  onClose: () => void
}) {
  const notices = useNotices()
  const [busy, run] = useAction()
  const everywhere = useWaiting(undefined)
  const towns = TOWNS.filter(({ id }) => everywhere.some((one) => one.townId === id))
  const [townId, setTownId] = useState(fixed ?? towns[0]?.id ?? '')
  const [barangay, setBarangay] = useState(ALL)
  const [say, setSay] = useState<SayToAll>({ words: '' })
  const tried = useRef<{ what: string; key: IdempotencyKey } | null>(null)
  const { places, unknown } = placesOf(everywhere.filter((one) => one.townId === townId))
  const who = { townId, ...(barangay !== ALL && { barangay }) }
  const { value: counted, failing } = useRead(townId && `waiting:${townId}:${barangay}`, () =>
    countWaiting(who),
  )
  const isEmpty = 'words' in say && say.words.trim() === ''

  const send = () => {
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

  return (
    <Dialog title="Write to everyone who is waiting" isKept={!isEmpty} onClose={onClose}>
      <div className="space-y-4">
        {!fixed && (
          <Select
            label="Town"
            value={townId}
            onChange={(next) => {
              setTownId(next)
              setBarangay(ALL)
            }}
            options={towns.map(({ id, label }) => ({ value: id, label }))}
          />
        )}
        <Select
          label="Where"
          value={barangay}
          onChange={setBarangay}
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
        <Who counted={counted} failing={failing} />
        <ChooseWords say={say} onChange={setSay} />
        <p className="text-[14px] text-soft">
          Every incident stays where it is. What people wrote to you still waits for an answer.
        </p>
      </div>
      <DialogButtons missing={isEmpty && 'Choose what to say, or write it.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={isEmpty || !counted || counted.people === 0}
          onClick={send}
        >
          <Send size={18} aria-hidden="true" />
          {counted ? `Send to ${count(counted.people, 'person', 'people')}` : 'Send'}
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
