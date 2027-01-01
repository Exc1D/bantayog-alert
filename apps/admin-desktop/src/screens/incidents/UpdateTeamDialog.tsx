import { useState } from 'react'
import { updateTeam, type TeamStep } from '../../data/actions'
import type { Team } from '../../lib/incidents'
import { Button, Dialog, DialogButtons, Select, TextArea, Tick } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'

interface Told {
  to: TeamStep
  label: string
  after: string[]
}

const SAID_YES = ['accepted', 'acknowledged']
const ON_IT = [...SAID_YES, 'en_route', 'on_scene']
const STEPS: Told[] = [
  { to: 'accepted', label: 'They said yes', after: ['pending'] },
  { to: 'en_route', label: 'They are on the way', after: ['pending', ...SAID_YES] },
  { to: 'on_scene', label: 'They are at the scene', after: ['pending', ...SAID_YES, 'en_route'] },
  { to: 'resolved', label: 'They are finished', after: ['pending', ...ON_IT] },
  { to: 'needs_help', label: 'They need more help', after: ['pending', ...ON_IT] },
  { to: 'cannot', label: 'They cannot go', after: ['pending'] },
  { to: 'cannot', label: 'They cannot finish it', after: ON_IT },
]

const ELSE = 'else'
/** The words of the buttons in their own app, so that the right agency is offered here. */
const REASONS = {
  needs_help: {
    ask: 'What do they need?',
    choices: ['Ambulance', 'Firefighters', 'Police', 'Rescue boat or tools', 'More people'],
  },
  cannot: {
    ask: 'Why not?',
    choices: [
      ...['The road is blocked', 'Too dangerous', 'Vehicle broke down', 'Called to another job'],
      ...['Too far away', 'Not fit to work'],
    ],
  },
}

interface Reason {
  chosen: string
  words: string
}
const reasonOf = ({ chosen, words }: Reason) => (chosen === ELSE ? words.trim() : chosen)
const reasonsFor = (to: TeamStep | undefined) =>
  to === 'needs_help' || to === 'cannot' ? REASONS[to] : undefined

function WhyOrWhat({
  to,
  value,
  onChange,
}: {
  to: TeamStep | undefined
  value: Reason
  onChange: (value: Reason) => void
}) {
  const about = reasonsFor(to)
  if (!about) return null
  return (
    <div className="mt-3 space-y-3">
      <Select
        label={about.ask}
        value={value.chosen}
        onChange={(chosen) => {
          onChange({ ...value, chosen })
        }}
        options={[
          { value: '', label: 'Choose…' },
          ...about.choices.map((words) => ({ value: words, label: words })),
          { value: ELSE, label: 'Something else' },
        ]}
      />
      {value.chosen === ELSE && (
        <TextArea
          label="In their words"
          maxLength={200}
          value={value.words}
          onChange={(e) => {
            onChange({ ...value, words: e.target.value })
          }}
        />
      )}
    </div>
  )
}

function whatIsMissing(to: TeamStep | undefined, summary: string, reason: Reason) {
  if (!to) return 'Choose what they told you.'
  if (to === 'resolved') return summary.trim() === '' && 'Write how it ended.'
  if (!reasonsFor(to) || reasonOf(reason) !== '') return false
  return to === 'cannot' ? 'Say why not.' : 'Say what they need.'
}

/** Without signal a team can still use the radio. Whoever hears it writes it down here. */
export function UpdateTeamDialog({
  team,
  name,
  over,
  onClose,
}: {
  team: Team
  name: string
  over: string | null
  onClose: () => void
}) {
  const [to, setTo] = useState<TeamStep>()
  const [summary, setSummary] = useState('')
  const [reason, setReason] = useState<Reason>({ chosen: '', words: '' })
  const { act, busy, isOver } = useWindow(onClose, over)
  if (isOver) return null
  const steps = STEPS.filter(({ after }) => after.includes(team.status))
  const missing = whatIsMissing(to, summary, reason)
  return (
    <Dialog title={`What did ${name} tell you?`} onClose={onClose}>
      <p className="mb-3 text-soft">
        For when they use the radio or a call, and not the app. Their phone shows it too, once it
        has signal.
      </p>
      <fieldset className="space-y-2">
        <legend className="sr-only">What they told you</legend>
        {steps.map((step) => (
          <label
            key={step.to}
            className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 font-semibold ${step.to === to ? 'border-info bg-info/10' : 'border-line hover:bg-raised'}`}
          >
            <Tick
              type="radio"
              name="team-step"
              checked={step.to === to}
              onChange={() => {
                setTo(step.to)
                setReason({ chosen: '', words: '' })
              }}
            />
            {step.label}
          </label>
        ))}
      </fieldset>
      <WhyOrWhat to={to} value={reason} onChange={setReason} />
      {to === 'resolved' && (
        <div className="mt-3">
          <TextArea
            label="How did it end?"
            hint="The citizen can read this."
            placeholder="Everyone is out. Nobody was hurt."
            maxLength={500}
            value={summary}
            onChange={(e) => {
              setSummary(e.target.value)
            }}
          />
        </div>
      )}
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={missing !== false}
          onClick={() => {
            if (!to) return
            const words = to === 'resolved' ? { summary: summary.trim() } : {}
            const why = reasonsFor(to) ? { reason: reasonOf(reason) } : {}
            void act(() => updateTeam(team.dispatchId, { to, ...words, ...why }), 'Written down.')
          }}
        >
          Save
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
