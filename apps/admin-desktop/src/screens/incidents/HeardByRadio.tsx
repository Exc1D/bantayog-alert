import { useId, useState } from 'react'
import { HELP_NEEDED, HOW_IT_ENDED, SEEN_THERE } from '@bantayog/shared-validators'
import { heardByRadio, type Heard } from '../../data/actions'
import { stepsAhead, writtenDown } from '../../lib/radio'
import { isWaitingForAnswer, type Team } from '../../lib/incidents'
import { Button, Dialog, DialogButtons, Field } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'

interface Choice {
  words: string
  /** Missing for "we are done": the office still has to say how. */
  heard?: Heard
}

function Choices({
  title,
  choices,
  picked,
  onPick,
}: {
  title: string
  choices: Choice[]
  picked: string | undefined
  onPick: (choice: Choice) => void
}) {
  const name = useId()
  return (
    <fieldset>
      <legend className="mb-1.5 text-[14px] text-soft">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <label
            key={choice.words}
            className="flex min-h-11 cursor-pointer items-center rounded-lg border border-line bg-raised px-3 py-2 font-semibold hover:bg-[#263043] has-checked:border-info has-checked:bg-info/20 has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-info"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={picked === choice.words}
              onChange={() => {
                onPick(choice)
              }}
            />
            {choice.words}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const DONE = 'We are done'
const say = (words: string): Choice => ({ words, heard: { text: words } })
const need = (words: string): Choice => ({ words, heard: { needs: words } })
const end = (words: string): Choice => ({ words, heard: { step: 'resolved', summary: words } })

interface Props {
  team: Team
  name: string
  over: string | null
  onClose: () => void
}

/**
 * A team with full hands says it by radio. One click here, and everybody reads it: the
 * other offices, the caller, and the team itself on its own phone.
 */
export function HeardByRadio({ team, name, over, onClose }: Props) {
  const [picked, setPicked] = useState<Choice>()
  const [isDone, setIsDone] = useState(false)
  const [own, setOwn] = useState('')
  const { act, busy, isOver } = useWindow(onClose, over)
  if (isOver) return null
  const pick = (choice: Choice) => {
    setIsDone(choice.words === DONE)
    setPicked(choice)
    setOwn('')
  }
  const heard = own.trim() ? { text: own.trim() } : picked?.heard
  const steps: Choice[] = [
    ...stepsAhead(team.status).map(({ words, step }) => ({ words, heard: { step } })),
    { words: DONE },
  ]
  const missing = isDone && !heard ? 'Choose how it ended.' : !heard && 'Choose what they said.'
  const common = { picked: own.trim() ? undefined : picked?.words, onPick: pick }
  return (
    <Dialog title={`What did ${name} say by radio?`} onClose={onClose}>
      <div className="space-y-4">
        <Choices
          {...common}
          title="Where they are"
          choices={steps}
          picked={isDone ? DONE : common.picked}
        />
        {isDone && (
          <Choices
            title="How did it end? The caller is told this too."
            choices={HOW_IT_ENDED.map(end)}
            picked={picked?.words}
            onPick={setPicked}
          />
        )}
        {!isDone && !isWaitingForAnswer(team) && (
          <Choices {...common} title="They need more help" choices={HELP_NEEDED.map(need)} />
        )}
        {!isDone && (
          <>
            <Choices {...common} title="What they see" choices={SEEN_THERE.map(say)} />
            <Field
              label="Something else they said"
              autoComplete="off"
              maxLength={500}
              value={own}
              onChange={(e) => {
                setOwn(e.target.value)
              }}
            />
          </>
        )}
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={!heard}
          onClick={() => {
            if (!heard) return
            void act(() => heardByRadio(team.dispatchId, heard), writtenDown(name, heard))
          }}
        >
          Write it down
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
