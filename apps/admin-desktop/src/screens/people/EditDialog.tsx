import { useState } from 'react'
import { sendPasswordLink, updateAccount } from '../../data/actions'
import { useAction, useNotices } from '../../ui/Notices'
import { Button, Dialog, DialogButtons } from '../../ui/ui'
import { changes, signsOut, whatIsMissing, type Needs, type PersonForm } from './person'
import { PersonFields } from './PersonFields'

export function EditDialog({
  uid,
  before,
  ask,
  onClose,
}: {
  uid: string
  before: PersonForm
  ask: Needs
  onClose: () => void
}) {
  const [form, setForm] = useState(before)
  const [busy, run] = useAction()
  const notices = useNotices()
  const changed = changes(before, form)
  const isSame = Object.keys(changed).length === 0
  const missing =
    whatIsMissing(form, ask, before) ?? (isSame ? 'Nothing is changed yet.' : undefined)
  const save = async () => {
    const name = form.name.trim()
    if (!(await run(() => updateAccount(uid, changed), `${name} was changed.`))) return
    onClose()
    const { email } = changed
    if (!email) return
    // Without this they have a sign-in and no way to open it.
    await sendPasswordLink(email).then(
      () => {
        notices.done(`${name} was changed. We sent a password link to ${email}.`)
      },
      () => {
        notices.failed(`${name} was changed, but the email did not go. Send it from their account.`)
      },
    )
  }
  return (
    <Dialog title={`Change ${before.name}`} onClose={onClose}>
      <div className="space-y-4">
        <PersonFields form={form} onChange={setForm} ask={ask} />
        {signsOut(changed) && (
          <p className="text-[14px] font-semibold text-warn">
            They are signed out, and have to sign in again. Call them first.
          </p>
        )}
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button look="act" busy={busy} disabled={missing !== undefined} onClick={() => void save()}>
          Save
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
