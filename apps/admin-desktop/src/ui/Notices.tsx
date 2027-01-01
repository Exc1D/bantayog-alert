import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AlertTriangle, Check, Eye, HelpCircle, X } from 'lucide-react'
import { failure } from '../lib/words'

export interface Notice {
  id: number
  kind: 'done' | 'failed' | 'waiting' | 'heard' | 'warned'
  text: string
  /** The way back, or the step that is easily forgotten. `done` is what it says after. */
  undo?: { label: string; run: () => Promise<unknown>; done?: string }
  /** Where to see it. */
  at?: string
}

interface Notices {
  done: (text: string, undo?: Notice['undo']) => void
  failed: (err: unknown) => void
  /** Not known yet. Stays until the answer replaces it. */
  waiting: (text: string) => void
  /** It is done, but not all of it worked. Stays until it is read. */
  warned: (text: string) => void
  /** Somebody outside answered. Stays until it is read, and never hides a failure. */
  heard: (text: string, at?: string) => void
}

interface View {
  notice: Notice | null
  undoing: boolean
  undo: (step: NonNullable<Notice['undo']>) => void
  dismiss: () => void
}

const NoticesContext = createContext<Notices | null>(null)
const ViewContext = createContext<View | null>(null)

export function useNotices(): Notices {
  const notices = useContext(NoticesContext)
  if (!notices) throw new Error('useNotices must be used inside NoticesProvider')
  return notices
}

const NOTICE = {
  done: { Icon: Check, tone: 'text-good', edge: 'border-good/60' },
  failed: { Icon: AlertTriangle, tone: 'text-alarm', edge: 'border-alarm' },
  waiting: { Icon: HelpCircle, tone: 'text-warn', edge: 'border-warn' },
  warned: { Icon: AlertTriangle, tone: 'text-warn', edge: 'border-warn' },
  heard: { Icon: Eye, tone: 'text-info', edge: 'border-info' },
}

const DONE_MS = 6_000
/** Long enough to read, see the mistake and press the button. */
const UNDO_MS = 15_000

/** One line that says what just happened, with a way back. */
export function NoticesProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null)
  const [undoing, setUndoing] = useState(false)

  // Good news belongs to the page it happened on. Failures come along.
  const { pathname } = useLocation()
  const [shownOn, setShownOn] = useState(pathname)
  if (shownOn !== pathname) {
    setShownOn(pathname)
    if (notice?.kind === 'done') setNotice(null)
  }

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
      warned: (text) => {
        show({ kind: 'warned', text })
      },
      heard: (text, at) => {
        const next: Notice = {
          ...{ id: Date.now(), kind: 'heard', text },
          ...(at && { at }),
        }
        setNotice((now) => (now?.kind === 'failed' ? now : next))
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

  async function undo({ run, done = 'Undone.' }: NonNullable<Notice['undo']>) {
    setUndoing(true)
    try {
      await run()
      show({ kind: 'done', text: done })
    } catch (err) {
      failed(err)
    } finally {
      setUndoing(false)
    }
  }

  const view: View = {
    notice,
    undoing,
    undo: (step) => void undo(step),
    dismiss: () => {
      setNotice(null)
    },
  }
  return (
    <NoticesContext.Provider value={value}>
      <ViewContext.Provider value={view}>{children}</ViewContext.Provider>
    </NoticesContext.Provider>
  )
}

/**
 * Where notices appear. On a phone it takes its own room above the menu, so it
 * never covers the call button or a warning. A dialog fills the screen, so then
 * it goes to the top.
 */
export function NoticeBar() {
  const view = useContext(ViewContext)
  if (!view) throw new Error('NoticeBar must be used inside NoticesProvider')
  const { notice, undoing, undo, dismiss } = view
  const { Icon, tone, edge } = NOTICE[notice?.kind ?? 'done']
  const undoIt = notice?.undo
  return (
    <div
      aria-live="assertive"
      className="shrink-0 lg:fixed lg:bottom-16 lg:right-4 lg:z-[1300] lg:max-w-[400px] [body:has([aria-modal=true])_&]:fixed [body:has([aria-modal=true])_&]:inset-x-3 [body:has([aria-modal=true])_&]:bottom-auto [body:has([aria-modal=true])_&]:top-3 [body:has([aria-modal=true])_&]:z-[1300] [body:has([aria-modal=true])_&]:mx-auto"
    >
      {notice && (
        <div
          role={notice.kind === 'failed' ? 'alert' : 'status'}
          className={`mx-3 my-2 flex items-center gap-3 rounded-xl border bg-raised px-4 py-2 shadow-2xl lg:m-0 lg:py-3 ${edge}`}
        >
          <Icon size={20} className={`shrink-0 ${tone}`} aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium">{notice.text}</p>
          {notice.at && (
            <Link
              to={notice.at}
              onClick={dismiss}
              className="inline-flex min-h-11 shrink-0 items-center rounded-md px-3 font-bold text-info hover:bg-panel"
            >
              Look
            </Link>
          )}
          {undoIt && (
            <button
              type="button"
              disabled={undoing}
              onClick={() => {
                undo(undoIt)
              }}
              className="min-h-11 shrink-0 rounded-md px-3 font-bold text-info hover:bg-panel disabled:opacity-50"
            >
              {undoIt.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={dismiss}
            className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-md text-soft hover:bg-panel"
          >
            <X size={18} />
          </button>
        </div>
      )}
    </div>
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
