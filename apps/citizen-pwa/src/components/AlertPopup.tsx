import { useEffect, useRef } from 'react'
import type { AlertDoc } from '@bantayog/shared-types'
import { Bantay } from '@bantayog/shared-ui/bantay'
import { useFocusTrap } from '../hooks/useFocusTrap.js'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { AlertFactLines } from './AlertFactLines.js'
import { AlertTitle } from './AlertTitle.js'
import { ChangedLine } from './ChangedLine.js'
import { townsOf } from './HomeTab/town-status.js'
import { SignalNote } from './SignalGuide.js'

/** A new warning, over whatever somebody was looking at. */
export function AlertPopup({
  alert,
  onView,
  onClose,
}: {
  alert: AlertDoc
  onView: () => void
  onClose: () => void
}) {
  const { language, t } = useLanguage()
  const townId = useHomeTown()
  const ref = useRef<HTMLDivElement>(null)
  useFocusTrap(ref, true)
  useEffect(() => {
    // With large letters the focused button pulls the warning itself out of sight.
    if (ref.current) ref.current.scrollTop = 0
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  const towns = townsOf(alert)
  return (
    <div className="fixed inset-0 z-[10000] bg-surface-900/60">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="foreground-alert-title"
        lang={language}
        className="absolute left-1/2 top-1/2 max-h-[85dvh] w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[26px] bg-white p-5 text-center text-surface-900"
      >
        <Bantay mood="alarm" className="mx-auto block h-32 w-auto large:hidden" />
        <p className="m-0 mt-2 empty:hidden">
          <ChangedLine alert={alert} />
        </p>
        <h2
          id="foreground-alert-title"
          className="m-0 mt-2 text-balance font-display text-[1.6875rem] font-extrabold leading-tight"
        >
          <AlertTitle alert={alert} townId={townId} />
        </h2>
        {towns ? <p className="m-0 mt-1 text-base font-bold leading-snug">{towns}</p> : null}
        <AlertFactLines alert={alert} className="mt-1 text-base" />
        <p className="m-0 mt-1 text-base leading-snug">{alert.body}</p>
        <SignalNote alert={alert} />
        <button type="button" className="btn btn--red btn--full mt-4" onClick={onView}>
          {t('shell.alert.view')}
        </button>
        <button
          type="button"
          className="mt-1 min-h-11 w-full border-0 bg-transparent text-base font-bold text-surface-900"
          onClick={onClose}
        >
          {t('common.close')}
        </button>
      </div>
    </div>
  )
}
