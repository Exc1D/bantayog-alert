import { useState } from 'react'
import { collection, doc, getDoc, query, where } from 'firebase/firestore'
import { db } from '../app/firebase'
import { answerDeletion, keepForCase } from '../data/actions'
import { useLiveQuery } from '../data/useLiveQuery'
import { useNow } from '../data/useNow'
import { useRead } from '../data/useRead'
import { OPEN_DELETIONS, toDeletion, type Deletion } from '../lib/deletions'
import { ago } from '../lib/words'
import { useAction } from '../ui/Notices'
import { Button, Dialog, DialogButtons, Tag, TextArea } from '../ui/ui'

/** Tells people without a name apart. Deleting the wrong one cannot be undone. */
const codeOf = ({ citizenUid }: Deletion) => citizenUid.slice(-6).toUpperCase()

/** Their name, if they ever gave one. */
function useCitizenName(uid: string): string | null {
  const { value } = useRead(`users/${uid}`, async () => {
    const name: unknown = (await getDoc(doc(db, 'users', uid))).data()?.displayName
    return typeof name === 'string' && name ? name : null
  })
  return value ?? null
}

interface AboutProps {
  deletion: Deletion
  /** "Rosa Diaz", or "citizen 4F8K2P". */
  name: string
  onClose: () => void
}

function DeleteDialog({ deletion, name, onClose }: AboutProps) {
  const [busy, run] = useAction()
  const answer = async (isAllowed: boolean) => {
    const done = isAllowed
      ? 'Everything about them will be deleted in a few minutes.'
      : 'Nothing is deleted. They can use their account again.'
    if (await run(() => answerDeletion(deletion.id, isAllowed), done)) onClose()
  }
  return (
    <Dialog title={`Delete everything about ${name}?`} onClose={onClose}>
      <p>
        Their name, number, photos and exact places are deleted. What happened, and when, stays in
        your records without them.
      </p>
      <p className="mt-2 font-semibold text-warn">It starts within minutes and cannot be undone.</p>
      <DialogButtons>
        <Button busy={busy} onClick={() => void answer(false)}>
          Refuse, and give the account back
        </Button>
        <Button look="stop" busy={busy} onClick={() => void answer(true)}>
          Delete it all
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function KeepDialog({ deletion, name, onClose }: AboutProps) {
  const [why, setWhy] = useState('')
  const [busy, run] = useAction()
  const save = async () => {
    const keep = () => keepForCase(deletion.id, true, why)
    if (await run(keep, 'Kept. Nothing is deleted until you let it go.')) onClose()
  }
  return (
    <Dialog title={`Keep the records of ${name} for now?`} onClose={onClose}>
      <TextArea
        label="Why must they stay?"
        hint="Only for a real case, such as an investigation or an order of a court."
        maxLength={1000}
        value={why}
        onChange={(e) => {
          setWhy(e.target.value)
        }}
      />
      <DialogButtons missing={why.trim() === '' && 'Write why first.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button look="act" busy={busy} disabled={why.trim() === ''} onClick={() => void save()}>
          Keep them
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

const STATE_WORDS = {
  waiting: 'They cannot use their account until you answer.',
  deleting: 'You said yes. It is being deleted.',
  stuck: 'Deleting failed. Tell whoever looks after this app.',
}

type AskingDialog = typeof DeleteDialog | typeof KeepDialog

function LetGo({ id }: { id: string }) {
  const [busy, run] = useAction()
  return (
    <Button
      busy={busy}
      onClick={() => {
        void run(
          () => keepForCase(id, false, 'The case is over'),
          'They are not kept for a case any more.',
        )
      }}
    >
      The case is over
    </Button>
  )
}

function DeletionButtons({
  deletion: { id, state, isKept },
  name,
  onAsk,
}: {
  deletion: Deletion
  name: string
  onAsk: (dialog: AskingDialog) => void
}) {
  if (isKept) return <LetGo id={id} />
  return (
    <>
      {state === 'waiting' && (
        <Button
          onClick={() => {
            onAsk(DeleteDialog)
          }}
        >
          Answer<span className="sr-only"> {name}</span>
        </Button>
      )}
      <Button
        look="bare"
        onClick={() => {
          onAsk(KeepDialog)
        }}
      >
        Keep for a case<span className="sr-only"> {name}</span>
      </Button>
    </>
  )
}

function DeletionRow({ deletion }: { deletion: Deletion }) {
  const now = useNow(60_000)
  const given = useCitizenName(deletion.citizenUid)
  const code = codeOf(deletion)
  const name = given ?? `citizen ${code}`
  const [Asking, setAsking] = useState<AskingDialog | null>(null)
  const { state, isKept, keptWhy } = deletion
  if (!state) return null
  return (
    <li className="rounded-xl border border-line bg-panel p-3">
      <p className="font-bold">
        {given ?? 'No name given'}{' '}
        <span className="text-[14px] font-normal text-soft">Account {code}</span>{' '}
        {isKept && <Tag tone="warn">Kept for a case</Tag>}
      </p>
      <p className="text-[14px] text-soft">
        Asked {ago(deletion.askedAt, now)}. {isKept ? `“${keptWhy}”` : STATE_WORDS[state]}
      </p>
      {state !== 'stuck' && (
        <div className="mt-2 flex flex-wrap gap-2">
          <DeletionButtons
            deletion={deletion}
            name={name}
            onAsk={(dialog) => {
              setAsking(() => dialog)
            }}
          />
        </div>
      )}
      {Asking && (
        <Asking
          deletion={deletion}
          name={name}
          onClose={() => {
            setAsking(null)
          }}
        />
      )}
    </li>
  )
}

/** Citizens may ask to be forgotten. Until the province answers, nothing happens. */
export function Deletions() {
  const { items, ready, failed } = useLiveQuery(
    'deletions',
    () => query(collection(db, 'erasure_requests'), where('status', 'in', OPEN_DELETIONS)),
    toDeletion,
  )
  const open = items.filter(({ state }) => state).sort((a, b) => a.askedAt - b.askedAt)
  return (
    <section aria-label="Asked to be deleted" className="mb-7">
      <h2 className="mb-2 flex flex-wrap items-center gap-2 text-[17px] font-bold">
        Asked to be deleted{' '}
        <Tag tone={open.some(({ state }) => state === 'waiting') ? 'warn' : 'quiet'}>
          {open.length}
        </Tag>
        <span className="text-[14px] font-normal text-quiet">
          Citizens who want their data gone.
        </span>
      </h2>
      {failed && <p className="text-[14px] text-warn">We cannot see them right now.</p>}
      {ready && open.length === 0 && <p className="text-[14px] text-soft">Nobody is waiting.</p>}
      <ul className="space-y-2">
        {open.map((deletion) => (
          <DeletionRow key={deletion.id} deletion={deletion} />
        ))}
      </ul>
    </section>
  )
}
