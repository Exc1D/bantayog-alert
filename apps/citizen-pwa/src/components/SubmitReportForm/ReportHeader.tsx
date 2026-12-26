import type { ReactNode } from 'react'
import { ArrowLeft, Phone } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'
import { SceneHeader } from '../SceneHeader.js'
import { pointToMissing } from '../point-to-missing.js'

/** The top of every report screen: way back, where you are, 911, and Bantay's question. */
export function ReportHeader({
  title,
  step,
  isUrgent = false,
  onBack,
  isBackDisabled = false,
  children,
}: {
  title: string
  /** Left out before the first question. */
  step?: 1 | 2 | 3
  /** Someone is in danger: 911 is in the bottom bar, and the top stays small. */
  isUrgent?: boolean
  onBack: () => void
  isBackDisabled?: boolean
  children?: ReactNode
}) {
  const { t } = useLanguage()
  const back = (
    <button
      type="button"
      onClick={onBack}
      disabled={isBackDisabled}
      aria-label={t('common.back')}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-white text-surface-900 disabled:opacity-40"
    >
      <ArrowLeft size={22} aria-hidden="true" />
    </button>
  )
  if (isUrgent) {
    return (
      <SceneHeader
        title={title}
        sky="emergency"
        mood="alarm"
        isCompact
        isAlertNamed={false}
        leading={back}
      >
        {children}
      </SceneHeader>
    )
  }
  return (
    <SceneHeader
      title={title}
      sky="active"
      mood="alert"
      isCompact
      isAlertNamed={!step}
      controls={
        <>
          {back}
          {step ? (
            <p className="m-0 mr-auto flex min-h-11 items-center whitespace-nowrap rounded-full bg-white px-4 text-sm font-bold text-surface-900">
              <span className="sr-only">{t('wizard.stepOf', { step })}</span>
              <span aria-hidden="true">{t('wizard.stepShort', { step })}</span>
            </p>
          ) : null}
          <a
            href="tel:911"
            aria-label={t('fast.call911')}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-danger-600 px-4 text-base font-bold text-white no-underline"
          >
            <Phone size={18} aria-hidden="true" />
            911
          </a>
        </>
      }
    >
      {children}
    </SceneHeader>
  )
}

export const QUESTION_CLASS =
  'm-0 p-0 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900'

/** A choice that can be tapped on and off. Red ones mean someone needs rescue. */
export function Choice({
  isChosen,
  isRed = false,
  onClick,
  children,
}: {
  isChosen: boolean
  isRed?: boolean
  onClick: () => void
  children: ReactNode
}) {
  const chosen = isRed ? 'bg-danger-600 text-white' : 'bg-surface-900 text-white'
  return (
    <button
      type="button"
      aria-pressed={isChosen}
      onClick={onClick}
      className={`min-h-12 rounded-2xl border-0 px-4 py-2 text-base font-bold leading-tight ${
        isChosen ? chosen : 'bg-surface-100 text-surface-900 active:bg-surface-200'
      }`}
    >
      {children}
    </button>
  )
}

/**
 * The bottom of every report screen: what is still missing, then the one button.
 * While something is missing the button is grey but not dead: it goes there.
 */
export function BottomBar({
  missing,
  label,
  onGo,
  isRed = false,
  isBusy = false,
  beside,
  children,
}: {
  missing: MessageKey | null
  label: string
  onGo: () => void
  isRed?: boolean
  isBusy?: boolean
  /** Sits left of the button, such as the 911 link. */
  beside?: ReactNode
  children?: ReactNode
}) {
  const { t } = useLanguage()
  return (
    <div
      className="sticky bottom-0 z-float mt-auto large:static border-t border-surface-200 bg-white px-4 pt-3"
      style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))' }}
    >
      {missing ? (
        <p role="status" className="m-0 mb-2 text-center text-base font-bold text-surface-900">
          {t(missing)}
        </p>
      ) : null}
      {children ? <div className="mb-3 empty:hidden">{children}</div> : null}
      <div className="flex gap-3 large:flex-col">
        {beside}
        <button
          type="button"
          onClick={() => {
            if (missing) pointToMissing(missing)
            else onGo()
          }}
          disabled={isBusy}
          aria-disabled={missing !== null}
          className={`btn ${isRed ? 'btn--red' : 'btn--primary'} min-w-0 flex-1`}
        >
          {label}
        </button>
      </div>
    </div>
  )
}

export function ReportScreen({ children }: { children: ReactNode }) {
  const { language } = useLanguage()
  return (
    <div lang={language} className="min-h-[100dvh] bg-white">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-lg flex-col">{children}</div>
    </div>
  )
}
