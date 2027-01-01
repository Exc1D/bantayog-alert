import { useState } from 'react'
import { updateTeam, type TeamStep } from '../../data/actions'
import type { Team } from '../../lib/incidents'
import { Button, Dialog, DialogButtons, TextArea, Tick } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'

const STEPS: { to: TeamStep; label: string; after: string[] }[] = [
  { to: 'accepted', label: 'They said yes', after: ['pending'] },
  { to: 'en_route', label: 'They are on the way', after: ['pending', 'accepted', 'acknowledged'] },
  {
    to: 'on_scene',
    label: 'They are at the scene',
    after: ['pending', 'accepted', 'acknowledged', 'en_route'],
  },
  {
    to: 'resolved',
    label: 'They are finished',
    after: ['pending', 'accepted', 'acknowledged', 'en_route', 'on_scene'],
  },
]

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
  const { act, busy, isOver } = useWindow(onClose, over)
  if (isOver) return null
  const steps = STEPS.filter(({ after }) => after.includes(team.status))
  const isWordless = to === 'resolved' && summary.trim() === ''
  const missing = !to ? 'Choose what they told you.' : isWordless && 'Write how it ended.'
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
              }}
            />
            {step.label}
          </label>
        ))}
      </fieldset>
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
            void act(() => updateTeam(team.dispatchId, to, summary), 'Written down.')
          }}
        >
          Save
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
