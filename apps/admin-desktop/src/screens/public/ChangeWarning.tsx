import { useState } from 'react'
import { changeWarning } from '../../data/actions'
import { useNow } from '../../data/useNow'
import { REQUIRES_EFFECTIVE_PERIOD } from '../../lib/declare-alert-form'
import { townsLine, type Warning } from '../../lib/warnings'
import { typeName } from '../../lib/words'
import { Button, Dialog, DialogButtons, Field, TextArea, TickRow } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'
import { BarangayPicker } from '../WarnDialog'

/** What a date and time field shows, in the time of this computer. */
function toField(at: number | undefined): string {
  if (at === undefined) return ''
  const there = new Date(at - new Date(at).getTimezoneOffset() * 60_000)
  return there.toISOString().slice(0, 16)
}

interface Form {
  message: string
  barangays: ReadonlySet<string>
  ends: string
}

const sameForm = (a: Form, b: Form) =>
  a.message.trim() === b.message.trim() &&
  a.ends === b.ends &&
  [...a.barangays].sort().join() === [...b.barangays].sort().join()

function whatIsMissing(form: Form, before: Form, hazard: string, now: number): string | undefined {
  if (form.message.trim() === '') return 'Write the message.'
  if (form.ends === '' && REQUIRES_EFFECTIVE_PERIOD.has(hazard)) return 'Say when it ends.'
  if (form.ends !== '' && new Date(form.ends).getTime() <= now) return 'It must end later than now.'
  return sameForm(form, before) ? 'Nothing has changed yet.' : undefined
}

const overOf = ({ wasEnded, shown }: Warning) =>
  wasEnded ? 'It was already ended.' : shown ? null : 'It is hidden from citizens now.'

/**
 * The river rises, or it takes longer. Ending it and sending a new one would
 * first tell every phone that it is over.
 */
export function ChangeWarning({ warning, onClose }: { warning: Warning; onClose: () => void }) {
  const now = useNow(30_000)
  const { act, busy, isOver } = useWindow(onClose, overOf(warning))
  const [opened] = useState(warning)
  const [before] = useState<Form>({
    message: warning.message,
    barangays: new Set(warning.details.barangays),
    ends: toField(warning.details.endsAt),
  })
  const [form, setForm] = useState(before)
  const [tellAgain, setTellAgain] = useState(true)
  if (isOver) return null
  const missing = whatIsMissing(form, before, warning.hazard, now)
  const set = (change: Partial<Form>) => {
    setForm({ ...form, ...change })
  }
  return (
    <Dialog title={`Change: ${typeName(warning.hazard)}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-soft">
          For {townsLine(warning.townIds)}. Another danger, or another town? Send a new warning.
        </p>
        {warning.version !== opened.version && !busy && (
          <p className="rounded-lg bg-warn/15 p-3" role="note">
            <strong>Somebody else just changed it.</strong> It now says: “{warning.message}”
          </p>
        )}
        <TextArea
          label="Message"
          hint={`${String(500 - form.message.length)} letters left.`}
          rows={4}
          maxLength={500}
          value={form.message}
          onChange={(e) => {
            set({ message: e.target.value })
          }}
        />
        <BarangayPicker
          townIds={warning.townIds}
          ticked={form.barangays}
          onChange={(barangays) => {
            set({ barangays })
          }}
        />
        <Field
          label={REQUIRES_EFFECTIVE_PERIOD.has(warning.hazard) ? 'Ends' : 'Ends (if you know)'}
          type="datetime-local"
          value={form.ends}
          onChange={(e) => {
            set({ ends: e.target.value })
          }}
        />
        <div>
          <TickRow
            label="Tell people again"
            checked={tellAgain}
            onChange={() => {
              setTellAgain(!tellAgain)
            }}
          />
          <p className="text-[14px] text-soft">
            {tellAgain
              ? 'Phones with alerts turned on ring, and everybody sees it as new.'
              : 'Only the words change. For a spelling mistake.'}
          </p>
        </div>
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look={tellAgain ? 'stop' : 'act'}
          busy={busy}
          disabled={missing !== undefined}
          onClick={() => {
            void act(
              () =>
                changeWarning({
                  alertId: warning.id,
                  message: form.message.trim(),
                  barangays: [...form.barangays],
                  endsAt: form.ends === '' ? null : new Date(form.ends).getTime(),
                  tellAgain,
                  seenAt: warning.version,
                }),
              tellAgain ? 'Changed. People were told.' : 'Changed.',
            )
          }}
        >
          {tellAgain ? 'Change it and tell people' : 'Change the words'}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
