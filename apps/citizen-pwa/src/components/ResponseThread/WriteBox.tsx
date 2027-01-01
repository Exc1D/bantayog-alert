import { useEffect, useRef, useState } from 'react'
import { PencilLine, Send } from 'lucide-react'
import { MAX_TALK_WORDS } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import { saveDraft, savedDraft } from '../../lib/story-store.js'
import type { MessageKey } from '../../utils/translations.js'
import { ErrorNote } from '../ErrorNote.js'
import { FIELD_CLASS } from '../field-class.js'

/** From here on they see how much still fits. */
const ALMOST_FULL = MAX_TALK_WORDS - 60

function LettersLeft({ words }: { words: string }) {
  const { t } = useLanguage()
  const left = MAX_TALK_WORDS - words.length
  return (
    <p role="status" className="m-0 mt-1 text-[0.9375rem] font-bold leading-snug empty:hidden">
      {words.length < ALMOST_FULL
        ? null
        : left > 0
          ? t('talk.lettersLeft', { count: left })
          : t('talk.full')}
    </p>
  )
}

interface Props {
  publicRef: string
  isSending: boolean
  label: MessageKey
  /** The next thing to do is to write. Else it is one quiet button. */
  isWanted: boolean
  problem: MessageKey | null
  onSend: (words: string) => Promise<boolean>
}

export function WriteBox({ publicRef, isSending, label, isWanted, problem, onSend }: Props) {
  const { t } = useLanguage()
  const [words, setWords] = useState(() => savedDraft(publicRef))
  const [isOpen, setOpen] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (isOpen) box.current?.focus()
  }, [isOpen])
  const keep = (next: string) => {
    setWords(next)
    saveDraft(publicRef, next)
  }
  const send = async () => {
    if (!(await onSend(words.trim()))) return
    keep('')
    setOpen(false)
  }
  if (!isOpen && !isWanted && words === '') {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true)
        }}
        className="btn btn--secondary btn--full"
      >
        <PencilLine size={20} aria-hidden="true" /> {t(label)}
      </button>
    )
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void send()
      }}
    >
      <label className="block text-base font-bold">
        {t(label)}
        <textarea
          ref={box}
          rows={3}
          maxLength={MAX_TALK_WORDS}
          value={words}
          onChange={(event) => {
            keep(event.target.value)
          }}
          className={`${FIELD_CLASS} max-h-56 py-3 [field-sizing:content]`}
        />
      </label>
      <LettersLeft words={words} />
      <p className="m-0 mt-1 text-[0.9375rem] leading-snug text-surface-700">{t('talk.hint')}</p>
      <div className="mt-3 grid gap-2">
        {problem ? <ErrorNote message={problem} /> : null}
        <button
          type="submit"
          disabled={isSending || words.trim() === ''}
          className="btn btn--primary btn--full"
        >
          <Send size={20} aria-hidden="true" /> {t(isSending ? 'common.sending' : 'talk.send')}
        </button>
        {isWanted ? null : (
          <button
            type="button"
            onClick={() => {
              keep('')
              setOpen(false)
            }}
            className="min-h-11 w-full border-0 bg-transparent text-base font-bold text-surface-900"
          >
            {t('talk.cancel')}
          </button>
        )}
      </div>
    </form>
  )
}
