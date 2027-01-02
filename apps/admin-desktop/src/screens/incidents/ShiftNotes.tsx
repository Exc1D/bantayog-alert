import { useState } from 'react'
import { NotebookPen } from 'lucide-react'
import { MAX_SHIFT_NOTE, type ShiftNote } from '@bantayog/shared-validators'
import { gotShiftNote, leaveShiftNote } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { clock } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button, Dialog, DialogButtons, TextArea } from '../../ui/ui'

/** "Read by Ben Cruz", without the one who wrote it. */
function readWords({ readBy, byUid }: ShiftNote): string {
  const others = readBy.filter(({ uid }) => uid !== byUid).map(({ name }) => name)
  return others.length > 0 ? `Read by ${others.join(', ')}` : 'Nobody else has read it yet'
}

function Words({ note }: { note: ShiftNote }) {
  return <p className="whitespace-pre-wrap break-words text-[15px]">{note.words}</p>
}

/**
 * What the last shift left, above the incidents until this person has read it. One small
 * box for all of them: a broken boat must never push a trapped family off the screen.
 * Whoever wrote it sees it too, because in some offices everybody uses one account.
 */
export function NotesForMe() {
  const { scope, notes, setNotes } = useLive()
  const [busy, run] = useAction()
  const [isOpen, setIsOpen] = useState(false)
  const unread = notes.filter(({ readBy }) => !readBy.some(({ uid }) => uid === scope.uid))
  const [newest] = unread
  if (!newest && !isOpen) return null
  const isMine = newest?.byUid === scope.uid
  return (
    <section aria-label="From the last shift">
      {newest && (
        <div className="mb-4 rounded-xl border border-info bg-panel px-3 pb-1 pt-2.5">
          <p className="flex items-center gap-2 text-[14px] text-soft">
            <NotebookPen size={16} className="shrink-0 text-info" aria-hidden="true" />
            <span>
              {isMine ? 'You left a note' : `${newest.by} left a note`}, {clock(newest.at)}
              {isMine && `. ${readWords(newest)}`}
            </span>
          </p>
          <p className="line-clamp-2 break-words text-[15px]">{newest.words}</p>
          <div className="flex flex-wrap gap-x-5">
            <Button
              look="bare"
              className="px-0"
              onClick={() => {
                setIsOpen(true)
              }}
            >
              {unread.length > 1 ? `Read all ${String(unread.length)}` : 'Read all of it'}
            </Button>
            <Button
              look="bare"
              className="px-0"
              busy={busy}
              onClick={() => {
                void run(async () => {
                  setNotes((await gotShiftNote(newest.id)).notes)
                })
              }}
            >
              {/* On a shared account only the next person may clear it away. */}
              {isMine ? 'I am the next shift. Got it' : 'Got it'}
            </Button>
          </div>
        </div>
      )}
      {isOpen && (
        <Dialog
          title="From the last shift"
          onClose={() => {
            setIsOpen(false)
          }}
        >
          <AllNotes notes={notes} />
        </Dialog>
      )}
    </section>
  )
}

function AllNotes({ notes }: { notes: ShiftNote[] }) {
  return (
    <section aria-label="Notes of the last 7 days" className="mt-4">
      <h3 className="mb-2 text-[14px] font-semibold text-soft">Notes of the last 7 days</h3>
      <ul className="space-y-3">
        {notes.map((note) => (
          <li key={note.id} className="border-l-2 border-line pl-3">
            <p className="text-[13px] text-quiet">
              {note.by}, {clock(note.at)}. {readWords(note)}.
            </p>
            <Words note={note} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function NoteDialog({ onClose }: { onClose: () => void }) {
  const { notes, setNotes } = useLive()
  const [words, setWords] = useState('')
  const [busy, run] = useAction()
  const leave = async () => {
    const isLeft = await run(async () => {
      setNotes((await leaveShiftNote(words)).notes)
    }, 'Your note waits for the next shift.')
    if (isLeft) onClose()
  }
  return (
    <Dialog title="A note for the next shift" isKept={words.trim() !== ''} onClose={onClose}>
      <TextArea
        label="What must they know that is not in the app?"
        hint="They see every incident by themselves. Do not write names or numbers of citizens here."
        placeholder="The rescue boat is broken until noon. Use the one of the coast guard."
        maxLength={MAX_SHIFT_NOTE}
        value={words}
        onChange={(e) => {
          setWords(e.target.value)
        }}
      />
      {notes.length > 0 && <AllNotes notes={notes} />}
      <DialogButtons>
        <Button onClick={onClose}>Close</Button>
        <Button look="act" busy={busy} disabled={words.trim() === ''} onClick={() => void leave()}>
          Leave the note
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

export function LeaveNote() {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <Button
        look="bare"
        className="w-full"
        onClick={() => {
          setIsOpen(true)
        }}
      >
        <NotebookPen size={18} aria-hidden="true" /> Note for the next shift
      </Button>
      {isOpen && (
        <NoteDialog
          onClose={() => {
            setIsOpen(false)
          }}
        />
      )}
    </>
  )
}
