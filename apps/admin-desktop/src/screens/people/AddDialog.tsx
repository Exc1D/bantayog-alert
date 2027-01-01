import { useState, type ReactNode } from 'react'
import { sendPasswordLink } from '../../data/actions'
import { useAction, useNotices } from '../../ui/Notices'
import { Button, Dialog, DialogButtons } from '../../ui/ui'
import { details, whatIsMissing, type Needs, type PersonForm } from './person'
import { PersonFields } from './PersonFields'

/** Adds someone, and sends them the link that opens their account. */
export function AddDialog({
  title,
  button,
  start = {},
  ask,
  children,
  missing: missingFirst,
  add,
  onClose,
}: {
  title: string
  button: string
  /** What is already decided, such as the admin's own town. */
  start?: Partial<PersonForm>
  ask: Needs
  children?: ReactNode
  missing?: string | undefined
  add: (person: ReturnType<typeof details>) => Promise<unknown>
  onClose: () => void
}) {
  const [form, setForm] = useState<PersonForm>({
    ...{ name: '', email: '', mobile: '', agencyId: '', townId: '' },
    ...start,
  })
  const [busy, run] = useAction()
  const notices = useNotices()
  const missing = missingFirst ?? whatIsMissing(form, ask)
  const save = async () => {
    const person = details(form)
    const { displayName: name, email } = person
    if (!(await run(() => add(person), `${name} was added.`))) return
    onClose()
    await sendPasswordLink(email).then(
      () => {
        notices.done(`${name} was added. We sent a link to ${email}, to choose a password.`)
      },
      () => {
        notices.failed(`${name} was added, but the email did not go. Send it from their account.`)
      },
    )
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="space-y-4">
        {children}
        <PersonFields form={form} onChange={setForm} ask={ask} />
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button look="act" busy={busy} disabled={missing !== undefined} onClick={() => void save()}>
          {button}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
