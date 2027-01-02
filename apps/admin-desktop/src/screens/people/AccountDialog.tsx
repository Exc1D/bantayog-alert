import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Skill } from '@bantayog/shared-validators'
import { resetSecondStep, sendPasswordLink } from '../../data/actions'
import type { Notice } from '../../ui/Notices'
import { useAction, useNotices } from '../../ui/Notices'
import { Button, Dialog, DialogButtons } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'
import { EditDialog } from './EditDialog'
import type { Needs, PersonForm } from './person'

export interface Account {
  uid: string
  name: string
  /** Missing on accounts from before people signed in with an email. */
  email?: string
  phone?: string
  agencyId: string
  townId: string
  active: boolean
  paused: boolean
  /** Only a responder has them. */
  skills?: Skill[]
}

interface Control {
  pause: (uid: string) => Promise<unknown>
  resume: (uid: string) => Promise<unknown>
  remove: (uid: string) => Promise<unknown>
  /** What is easily forgotten after turning it back on. */
  afterResume?: { text: string; next?: Notice['undo'] }
}

const alreadyDone = (name: string) => ({
  gone: `${name} was already removed.`,
  isPaused: `${name} is already paused.`,
  isBack: `${name} can already sign in again.`,
})

/** What someone else did to this account since the window opened. */
function changedMeanwhile({ name, paused }: Account, now: Account | undefined): string | null {
  const { gone, isPaused, isBack } = alreadyDone(name)
  if (!now || !(now.active || now.paused)) return gone
  if (now.paused === paused) return null
  return now.paused ? isPaused : isBack
}

function AccessHelp({ account }: { account: Account }) {
  const { name, uid, email } = account
  const notices = useNotices()
  const [isSending, send] = useAction()
  const [isResetting, reset] = useAction()
  return (
    <>
      <Button
        className="w-full"
        busy={isSending}
        disabled={!email}
        onClick={() => {
          if (email)
            void send(() => sendPasswordLink(email), `We sent a password link to ${email}.`)
        }}
      >
        Send a new password link
      </Button>
      <p className="text-[14px] text-soft">
        {email
          ? 'For a forgotten password, or when the first email got lost.'
          : 'This account has no email yet. Press “Change details” and add one.'}
      </p>
      <Button
        className="w-full"
        busy={isResetting}
        onClick={() => {
          void reset(async () => {
            const { wasOn } = await resetSecondStep(uid)
            notices.done(
              wasOn
                ? `${name} can set up the sign-in code on a new phone.`
                : `${name} has no sign-in code set up. A password is enough.`,
            )
          })
        }}
      >
        They lost their phone
      </Button>
      <p className="text-[14px] text-soft">
        Signs them out everywhere and lets them set up the 6-number code again. Be sure it is really
        them: call them first.
      </p>
    </>
  )
}

/** Where they are needed right now. */
export interface Job {
  incidentId: string
  /** "Ana Reyes is on the way" */
  says: string
}

/** Signed out in the middle of a job, they lose the map and the SOS button, and nobody replaces them. */
function OnAJob({ name, job }: { name: string; job: Job }) {
  return (
    <div className="rounded-lg border border-warn/60 p-3">
      <p className="font-bold text-warn">{job.says}.</p>
      <p className="mt-1 text-[14px] text-soft">
        To pause or remove {name}, first send someone else or stop them on that incident.
      </p>
      <Link
        to={`/incidents/${job.incidentId}`}
        className="mt-1 inline-flex min-h-11 items-center font-semibold text-info underline"
      >
        Open the incident
      </Link>
    </div>
  )
}

function ClosingButtons({
  paused,
  busy,
  onPause,
  onRemove,
}: {
  paused: boolean
  busy: boolean
  onPause: () => void
  onRemove: () => void
}) {
  return (
    <>
      <Button className="w-full" busy={busy} onClick={onPause}>
        {paused ? 'Turn the account back on' : 'Pause the account'}
      </Button>
      {!paused && (
        <p className="text-[14px] text-soft">
          They are signed out until you turn the account back on.
        </p>
      )}
      <Button look="bare" className="w-full text-alarm" onClick={onRemove}>
        Remove for good
      </Button>
    </>
  )
}

/** `account` stays as it was when this opened, so no button changes its meaning. */
export function AccountDialog({
  account,
  now,
  job,
  ask,
  control,
  onClose,
}: {
  account: Account
  /** The same account as it is now, or nothing when it is gone. */
  now: Account | undefined
  job?: Job | undefined
  ask: Needs
  control: Control
  onClose: () => void
}) {
  const [step, setStep] = useState<'menu' | 'edit' | 'remove'>('menu')
  const { name, uid, paused } = account
  const { gone, isPaused, isBack } = alreadyDone(name)
  const notices = useNotices()
  const { act, busy, isOver } = useWindow(onClose, changedMeanwhile(account, now))
  if (isOver) return null
  const resume = async () => {
    const isOn = await act(() => control.resume(uid), `${name} can sign in again.`, isBack)
    if (isOn && control.afterResume) {
      notices.done(control.afterResume.text, control.afterResume.next)
    }
  }
  if (step === 'edit') {
    const before: PersonForm = {
      ...{ name, email: account.email ?? '', mobile: account.phone?.replace(/^\+63/, '0') ?? '' },
      ...{ agencyId: account.agencyId, townId: account.townId },
      ...(account.skills && { skills: account.skills }),
    }
    return <EditDialog uid={uid} before={before} ask={ask} onClose={onClose} />
  }
  if (step === 'remove' && !job) {
    return (
      <Dialog title={`Remove ${name} for good?`} onClose={onClose}>
        <p className="text-soft">
          They are signed out and cannot come back with this account. To stop someone for a while,
          pause the account instead.
        </p>
        <DialogButtons>
          <Button onClick={onClose}>Keep {name}</Button>
          <Button
            look="stop"
            busy={busy}
            onClick={() => {
              void act(() => control.remove(uid), `${name} was removed.`, gone)
            }}
          >
            Remove for good
          </Button>
        </DialogButtons>
      </Dialog>
    )
  }
  return (
    <Dialog title={name} onClose={onClose}>
      <div className="space-y-2">
        {account.email && <p className="break-words text-soft">{account.email}</p>}
        <Button
          className="w-full"
          onClick={() => {
            setStep('edit')
          }}
        >
          Change details
        </Button>
        {!paused && <AccessHelp account={account} />}
        {job ? (
          <OnAJob name={name} job={job} />
        ) : (
          <ClosingButtons
            paused={paused}
            busy={busy}
            onPause={() => {
              if (paused) void resume()
              else void act(() => control.pause(uid), `${name} is paused.`, isPaused)
            }}
            onRemove={() => {
              setStep('remove')
            }}
          />
        )}
      </div>
    </Dialog>
  )
}
