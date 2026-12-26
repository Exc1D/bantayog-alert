import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { AlertTriangle, Check, X } from 'lucide-react'
import { failure } from '../lib/words'

interface Notice {
  id: number
  kind: 'done' | 'failed'
  text: string
  undo?: { label: string; run: () => Promise<unknown> }
}

interface Notices {
  done: (text: string, undo?: Notice['undo']) => void
  failed: (err: unknown) => void
}

const NoticesContext = createContext<Notices | null>(null)

export function useNotices(): Notices {
  const notices = useContext(NoticesContext)
  if (!notices) throw new Error('useNotices must be used inside NoticesProvider')
  return notices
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

  return (
    <NoticesContext.Provider value={value}>
      {children}
      <div
        aria-live="assertive"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[1300] flex justify-center px-4 lg:bottom-6"
      >
        {notice && (
          <div
            role={notice.kind === 'failed' ? 'alert' : 'status'}
            className={`pointer-events-auto flex max-w-xl items-center gap-3 rounded-xl border bg-raised px-4 py-3 shadow-2xl ${notice.kind === 'failed' ? 'border-alarm' : 'border-good/60'}`}
          >
            {notice.kind === 'failed' ? (
              <AlertTriangle size={20} className="shrink-0 text-alarm" />
            ) : (
              <Check size={20} className="shrink-0 text-good" />
            )}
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
