import { useState } from 'react'
import {
  MAX_ROLL_CALL_WORDS,
  ROLL_CALLS,
  type RollCallKind,
  type RollCallWho,
} from '@bantayog/shared-validators'
import { askEveryone } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { whoIsAsked } from '../../lib/roll-call'
import { TOWNS } from '../../lib/scope'
import { count, namesOf } from '../../lib/words'
import type { Rung } from '../../services/callables'
import { useNotices } from '../../ui/Notices'
import { Options } from '../../ui/Options'
import { Button, Dialog, DialogButtons, Select, TextArea } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'

const KINDS: { value: RollCallKind; label: string; hint: string }[] = [
  { value: 'come', label: ROLL_CALLS.come.en, hint: 'They answer how soon.' },
  {
    ...{ value: 'safe', label: ROLL_CALLS.safe.en },
    hint: 'Who needs help shows on every page, and rings.',
  },
  { value: 'tell', label: 'Tell them something', hint: 'You see who has read it.' },
  { value: 'test', label: 'Test if their phones ring', hint: 'They answer if they heard it.' },
]

const WHO: { value: RollCallWho; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'on_duty', label: 'Only who is on duty' },
  { value: 'off_duty', label: 'Only who is not on duty' },
]

const WORDS: Record<RollCallKind, string> = {
  come: 'Where to come, or what to bring (if needed)',
  safe: 'What happened (if needed)',
  tell: 'What do they have to know?',
  test: 'More words (if needed)',
}

/** Says how many phones rang. It stays on the screen when somebody has to be called. */
export function useSayRang() {
  const notices = useNotices()
  return ({ asked, silent }: Rung) => {
    const rang = `${count(asked - silent, 'phone')} rang.`
    if (silent === 0) notices.done(rang)
    else notices.warned(`${rang} ${String(silent)} did not: call those people.`)
  }
}

interface Props {
  /** They are on an incident, and have the radio. */
  out: Set<string>
  /** The town that the page shows, if it shows only one. */
  town: string
  onClose: () => void
}

export function AskEveryone({ out, town, onClose }: Props) {
  const { scope, responders } = useLive()
  const sayRang = useSayRang()
  const { act, busy } = useWindow(onClose, null)
  const [kind, setKind] = useState<RollCallKind>()
  const [who, setWho] = useState<RollCallWho>('everyone')
  const [townId, setTownId] = useState(town)
  const [words, setWords] = useState('')
  const { people, inNeed } = whoIsAsked(responders, { who, townId, out })
  const missing =
    (!kind && 'Choose what to ask.') ||
    (kind === 'tell' && !words.trim() && 'Write what they have to know.') ||
    (people.length === 0 && 'There is nobody to ask.')
  const send = () => {
    if (!kind) return
    void act(async () => {
      const ask = { kind, who, words: words.trim(), ...(townId && { townId }) }
      sayRang(await askEveryone(ask))
    })
  }
  return (
    <Dialog title="Ask everyone at once" isKept={words !== ''} onClose={onClose}>
      <div className="space-y-4">
        <Options name="What do you want to know?" options={KINDS} value={kind} onChange={setKind} />
        {kind && (
          <TextArea
            label={WORDS[kind]}
            value={words}
            maxLength={MAX_ROLL_CALL_WORDS}
            onChange={(e) => {
              setWords(e.target.value)
            }}
          />
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label="Who?"
            value={who}
            options={WHO}
            onChange={(value) => {
              setWho(value as RollCallWho)
            }}
          />
          {scope.level === 'province' && (
            <Select
              label="Town"
              value={townId}
              onChange={setTownId}
              options={[
                { value: '', label: 'All 12 towns' },
                ...TOWNS.map(({ id, label }) => ({ value: id, label })),
              ]}
            />
          )}
        </div>
        {inNeed.length > 0 && (
          <p className="font-semibold text-alarm">
            {namesOf(inNeed)}: needs help, and is not asked. Call them.
          </p>
        )}
        {out.size > 0 && (
          <p className="text-[14px] text-soft">
            Who is on an incident is not asked. They have the radio.
          </p>
        )}
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button look="act" busy={busy} disabled={Boolean(missing)} onClick={send}>
          Ring {count(people.length, 'phone')}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
