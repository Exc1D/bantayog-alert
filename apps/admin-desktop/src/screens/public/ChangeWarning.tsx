import { useState } from 'react'
import { warningName } from '@bantayog/shared-validators'
import { Megaphone } from 'lucide-react'
import { changeWarning } from '../../data/actions'
import { useNow } from '../../data/useNow'
import { REQUIRES_EFFECTIVE_PERIOD, timeInField, toTimeField } from '../../lib/declare-alert-form'
import { townsLine, type Warning } from '../../lib/warnings'
import { Button, Dialog, DialogButtons, Field, TextArea, TickRow } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'
import { useSendAndRing } from './useSendAndRing'
import { BarangayPicker, Preview } from '../WarnDialog'

interface Form {
  message: string
  barangays: ReadonlySet<string>
  starts: string
  ends: string
}

const formOf = ({ message, details }: Warning): Form => ({
  ...{ message, barangays: new Set(details.barangays) },
  ...{ starts: toTimeField(details.startsAt), ends: toTimeField(details.endsAt) },
})

const placeAndTime = ({ barangays, starts, ends }: Form) =>
  JSON.stringify([[...barangays].sort(), starts, ends])

/** Then somebody new is in danger, or nobody is any more, and they have to hear it. */
const isForOthers = (form: Form, before: Form) => placeAndTime(form) !== placeAndTime(before)

/** What phones will show under the title. */
function detailsOf(form: Form, before: Warning): Warning['details'] {
  const { startsAt: _start, endsAt: _end, ...same } = before.details
  const startsAt = timeOf(form.starts, before.details.startsAt)
  const endsAt = timeOf(form.ends, before.details.endsAt)
  return {
    ...{ ...same, barangays: [...form.barangays] },
    ...(startsAt !== null && { startsAt }),
    ...(endsAt !== null && { endsAt }),
  }
}

const isSame = (form: Form, before: Form) =>
  form.message.trim() === before.message.trim() && !isForOthers(form, before)

/** A field that nobody touched keeps its second. */
const timeOf = (field: string, before: number | undefined) =>
  field === toTimeField(before) ? (before ?? null) : timeInField(field)

function whatIsMissing(form: Form, warning: Warning, now: number) {
  const { hazard, details } = warning
  const startsAt = timeOf(form.starts, details.startsAt)
  const endsAt = timeOf(form.ends, details.endsAt)
  const needsPeriod = REQUIRES_EFFECTIVE_PERIOD.has(hazard)
  const wrong: [boolean, string][] = [
    [form.message.trim() === '', 'Write the message.'],
    [needsPeriod && startsAt === null, 'Say when it starts.'],
    [needsPeriod && endsAt === null, 'Say when it ends.'],
    [endsAt !== null && endsAt <= now, 'It must end later than now.'],
    [endsAt !== null && endsAt <= (startsAt ?? 0), 'It must end after it starts.'],
    [isSame(form, formOf(warning)), 'Nothing has changed yet.'],
  ]
  return wrong.find(([isWrong]) => isWrong)?.[1]
}

const SAID = 'The warning says this already.'
const overOf = ({ wasEnded, shown }: Warning) =>
  wasEnded ? 'It was already ended.' : shown ? null : 'It is hidden from citizens now.'

function Times({ hazard, form, set }: { hazard: string; form: Form; set: Change }) {
  const needsPeriod = REQUIRES_EFFECTIVE_PERIOD.has(hazard)
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(needsPeriod || form.starts !== '') && (
        <Field
          label="Starts"
          type="datetime-local"
          value={form.starts}
          onChange={(e) => {
            set({ starts: e.target.value })
          }}
        />
      )}
      <Field
        label={needsPeriod ? 'Ends' : 'Ends (if you know)'}
        type="datetime-local"
        value={form.ends}
        onChange={(e) => {
          set({ ends: e.target.value })
        }}
      />
    </div>
  )
}
type Change = (change: Partial<Form>) => void

function TellAgain({
  isTold,
  isLocked,
  onChange,
}: {
  isTold: boolean
  isLocked: boolean
  onChange: () => void
}) {
  if (isLocked) {
    return (
      <p className="text-[15px]">
        <strong>People will be told again.</strong> The place or the time changes, so everybody must
        hear it.
      </p>
    )
  }
  return (
    <div>
      <TickRow label="Tell people again" checked={isTold} onChange={onChange} />
      <p className="text-[14px] text-soft">
        {isTold
          ? 'Phones with alerts turned on ring, and everybody sees it as new.'
          : 'Only the words change. For a spelling mistake.'}
      </p>
    </div>
  )
}

/** Whoever goes on from the old one takes away what the other desk just added. */
function ChangedByOther({
  warning,
  onClose,
  onTakeOver,
}: {
  warning: Warning
  onClose: () => void
  onTakeOver: () => void
}) {
  return (
    <Dialog title="Somebody else just changed it" onClose={onClose}>
      <p className="mb-3">What you wrote here was not sent. The warning now says:</p>
      <Preview {...warning} />
      <DialogButtons>
        <Button onClick={onClose}>Leave it like this</Button>
        <Button look="act" onClick={onTakeOver}>
          Change this one
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function ReadAgain({
  warning,
  busy,
  isLate,
  onClose,
  onBack,
  onSend,
}: {
  warning: Warning
  busy: boolean
  /** Its end has passed while they were reading. */
  isLate: boolean
  onClose: () => void
  onBack: () => void
  onSend: () => void
}) {
  return (
    <Dialog title="Read it once more" onClose={onClose}>
      <Preview {...warning} />
      <p className="mt-3 text-[14px] text-soft">
        Phones with alerts turned on ring again, and everybody sees it as new.
      </p>
      <DialogButtons missing={isLate && 'Its end has passed. Go back.'}>
        <Button onClick={onBack}>Go back</Button>
        <Button look="stop" busy={busy} disabled={isLate} onClick={onSend}>
          <Megaphone size={18} aria-hidden="true" /> Change it and tell people
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/** Nobody's phone rings with words that were not read back. */
function NextStep({
  missing,
  busy,
  tellAgain,
  onClose,
  onRead,
  onSend,
}: {
  missing: string | undefined
  busy: boolean
  tellAgain: boolean
  onClose: () => void
  onRead: () => void
  onSend: () => void
}) {
  return (
    <DialogButtons missing={missing}>
      <Button onClick={onClose}>Go back</Button>
      <Button
        look="act"
        busy={busy}
        disabled={missing !== undefined}
        onClick={tellAgain ? onRead : onSend}
      >
        {tellAgain ? 'Next: read it once more' : 'Change the words'}
      </Button>
    </DialogButtons>
  )
}

const changeOf = (form: Form, before: Warning, tellAgain: boolean) => ({
  ...{ alertId: before.id, message: form.message.trim(), barangays: [...form.barangays] },
  startsAt: timeOf(form.starts, before.details.startsAt),
  endsAt: timeOf(form.ends, before.details.endsAt),
  ...{ tellAgain, seenAt: before.version },
})

function whyOver(warning: Warning, before: Warning, form: Form): string | null {
  // Ours got there, and only the answer was lost.
  const isSaid = warning.version !== before.version && isSame(form, formOf(warning))
  return overOf(warning) ?? (isSaid ? SAID : null)
}

/**
 * The river rises, or it takes longer. Ending it and sending a new one would
 * first tell every phone that it is over.
 */
export function ChangeWarning({ warning, onClose }: { warning: Warning; onClose: () => void }) {
  const now = useNow(30_000)
  /** What this change starts from. The live one may be newer. */
  const [before, setBefore] = useState(warning)
  const [form, setForm] = useState(() => formOf(warning))
  const [wantsToTell, setWantsToTell] = useState(true)
  const [isReading, setIsReading] = useState(false)
  const isNewer = warning.version !== before.version
  const sendAndRing = useSendAndRing()
  const { act, busy, isOver } = useWindow(onClose, whyOver(warning, before, form))
  if (isOver) return null
  if (isNewer && !busy) {
    return (
      <ChangedByOther
        warning={warning}
        onClose={onClose}
        onTakeOver={() => {
          setBefore(warning)
          setForm(formOf(warning))
          setIsReading(false)
        }}
      />
    )
  }
  const mustTell = isForOthers(form, formOf(before))
  const tellAgain = mustTell || wantsToTell
  const missing = whatIsMissing(form, before, now)
  const { message, barangays } = form
  const set: Change = (change) => {
    setForm({ ...form, ...change })
  }
  const done = tellAgain ? 'Changed. People were told.' : 'Changed.'
  const send = () =>
    sendAndRing(
      done,
      (action) => act(action, done, SAID),
      () => changeWarning(changeOf(form, before, tellAgain)),
    )
  if (isReading) {
    return (
      <ReadAgain
        warning={{ ...before, message: message.trim(), details: detailsOf(form, before) }}
        busy={busy}
        isLate={missing !== undefined}
        onClose={onClose}
        onBack={() => {
          setIsReading(false)
        }}
        onSend={() => void send()}
      />
    )
  }
  return (
    <Dialog title={`Change: ${warningName(warning.hazard, 'en')}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-soft">
          For {townsLine(warning.townIds)}. Another danger, or another town? Send a new warning.
        </p>
        <TextArea
          label="Message"
          hint={`${String(500 - message.length)} letters left.`}
          rows={4}
          maxLength={500}
          value={message}
          onChange={(e) => {
            set({ message: e.target.value })
          }}
        />
        <BarangayPicker
          townIds={warning.townIds}
          ticked={barangays}
          onChange={(next) => {
            set({ barangays: next })
          }}
        />
        <Times hazard={warning.hazard} form={form} set={set} />
        <TellAgain
          isTold={tellAgain}
          isLocked={mustTell}
          onChange={() => {
            setWantsToTell(!wantsToTell)
          }}
        />
      </div>
      <NextStep
        {...{ missing, busy, tellAgain, onClose }}
        onRead={() => {
          setIsReading(true)
        }}
        onSend={() => void send()}
      />
    </Dialog>
  )
}
