import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { AlertTriangle, Check, HelpCircle, X } from 'lucide-react'
import { failure } from '../lib/words'

interface Notice {
  id: number
  kind: 'done' | 'failed' | 'waiting'
  text: string
  undo?: { label: string; run: () => Promise<unknown> }
}

interface Notices {
  done: (text: string, undo?: Notice['undo']) => void
  failed: (err: unknown) => void
  /** Not known yet. Stays until the answer replaces it. */
  waiting: (text: string) => void
}

const NoticesContext = createContext<Notices | null>(null)

export function useNotices(): Notices {
  const notices = useContext(NoticesContext)
  if (!notices) throw new Error('useNotices must be used inside NoticesProvider')
  return notices
}

const NOTICE = {
  done: { Icon: Check, tone: 'text-good', edge: 'border-good/60' },
  failed: { Icon: AlertTriangle, tone: 'text-alarm', edge: 'border-alarm' },
  waiting: { Icon: HelpCircle, tone: 'text-warn', edge: 'border-warn' },
}

const DONE_MS = 6_000
const UNDO_MS = 15_000

/** One line at the bottom that says what just happened, with a way back. */
export function NoticesProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null)
  const [undoing, setUndoing] = useState(false)

  const show = useCallback((next: Omit<Notice, 'id'>) => {
    setNotice({ ...next, id: Date.now() })
  }, [])
  const failed = useCallback(
    (err: unknown) => {
      console.error('[admin]', err)
      show({ kind: 'failed', text: typeof err === 'string' ? err : failure(err) })
    },
    [show],
  )
  const value = useMemo<Notices>(
    () => ({
      done: (text, undo) => {
        show({ kind: 'done', text, ...(undo && { undo }) })
      },
      failed,
      waiting: (text) => {
        show({ kind: 'waiting', text })
      },
    }),
    [show, failed],
  )

  // Failures stay until someone reads them.
  useEffect(() => {
    if (notice?.kind !== 'done') return
    const timer = setTimeout(
      () => {
        setNotice(null)
      },
      notice.undo ? UNDO_MS : DONE_MS,
    )
    return () => {
      clearTimeout(timer)
    }
  }, [notice])

  async function undo(run: () => Promise<unknown>) {
    setUndoing(true)
    try {
      await run()
      show({ kind: 'done', text: 'Undone.' })
    } catch (err) {
      failed(err)
    } finally {
      setUndoing(false)
    }
  }

  const { Icon } = NOTICE[notice?.kind ?? 'done']
  return (
    <NoticesContext.Provider value={value}>
      {children}
      <div
        aria-live="assertive"
        className="pointer-events-none fixed inset-x-0 top-[72px] z-[1300] flex justify-center px-4 lg:bottom-4 lg:right-auto lg:top-auto lg:w-[380px]"
      >
        {notice && (
          <div
            role={notice.kind === 'failed' ? 'alert' : 'status'}
            className={`pointer-events-auto flex max-w-xl items-center gap-3 rounded-xl border bg-raised px-4 py-3 shadow-2xl ${NOTICE[notice.kind].edge}`}
          >
            <Icon size={20} className={`shrink-0 ${NOTICE[notice.kind].tone}`} />
            <p className="font-medium">{notice.text}</p>
            {notice.undo && (
              <button
                type="button"
                disabled={undoing}
                onClick={() => {
                  if (notice.undo) void undo(notice.undo.run)
                }}
                className="min-h-9 shrink-0 rounded-md px-3 font-bold text-info hover:bg-panel disabled:opacity-50"
              >
                {notice.undo.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => {
                setNotice(null)
              }}
              className="-mr-1 grid h-9 w-9 shrink-0 place-items-center rounded-md text-soft hover:bg-panel"
            >
              <X size={18} />
            </button>
          </div>
        )}
      </div>
    </NoticesContext.Provider>
  )
}

/** Runs one action at a time and reports how it went. */
export function useAction(): [
  busy: boolean,
  run: (action: () => Promise<unknown>, done?: string) => Promise<boolean>,
] {
  const notices = useNotices()
  const [busy, setBusy] = useState(false)
  const run = useCallback(
    async (action: () => Promise<unknown>, done?: string) => {
      setBusy(true)
      try {
        await action()
        if (done) notices.done(done)
        return true
      } catch (err) {
        notices.failed(err)
        return false
      } finally {
        setBusy(false)
      }
    },
    [notices],
  )
  return [busy, run]
}
