import { useRef } from 'react'
import { Building2, Clock, MapPin, X } from 'lucide-react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useFocusTrap } from '../hooks/useFocusTrap.js'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { AlertBadge } from './AlertBadge.js'
import { AlertFactLines } from './AlertFactLines.js'
import { AlertTitle } from './AlertTitle.js'
import { EmergencyCalls } from './EmergencyCalls.js'
import type { WayOut } from './HomeTab/town-status.js'
import { HighGroundFirst, OverWords } from './OverWords.js'
import { SignalNote } from './SignalGuide.js'
import type { Language } from '../utils/translations.js'

interface AlertDetailSheetProps {
  alert: (AlertDoc & { issuedBy?: string }) | null
  open: boolean
  towns: string
  /** Only an alert still in effect shows who to call. */
  isCurrent: boolean
  /** What people here still have to do because of another alert. */
  out: WayOut | null
  onClose: () => void
}

function formatTimestamp(ts: number, language: Language): string {
  return new Date(ts).toLocaleString(language === 'fil' ? 'fil-PH' : 'en-PH', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Asia/Manila',
  })
}

export function AlertDetailSheet({
  alert,
  open,
  towns,
  isCurrent,
  out,
  onClose,
}: AlertDetailSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const { language, t } = useLanguage()
  const townId = useHomeTown()
  useFocusTrap(sheetRef, open)

  if (!open || !alert) return null

  return (
    <div lang={language} className="fixed inset-0 z-50">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-surface-900/60"
        role="button"
        aria-label={t('common.close')}
        tabIndex={0}
        onClick={onClose}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onClose()
          }
        }}
      />
      {/* Sheet */}
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={alert.title}
        className="absolute bottom-0 left-0 right-0 max-h-[90svh] overflow-y-auto bg-white rounded-t-3xl p-5 shadow-2xl animate-[reveal-slide-up_0.3s_cubic-bezier(0.32,0.72,0,1)_forwards] motion-reduce:animate-none motion-reduce:translate-y-0"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="w-10 h-1 bg-surface-300 rounded-full mx-auto" />
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full border-0 bg-surface-100 hover:bg-surface-200 transition-colors"
            aria-label={t('common.close')}
          >
            <X size={20} className="text-surface-600" />
          </button>
        </div>
        <div className="px-2 pb-6">
          {/* Severity badge */}
          <div className="mb-4">
            <AlertBadge alert={alert} isCurrent={isCurrent} />
          </div>

          {/* Title */}
          <h2 className="mb-3 mt-0 font-display text-[1.625rem] font-extrabold leading-[1.1] text-surface-900">
            <AlertTitle alert={alert} isCurrent={isCurrent} townId={townId} />
          </h2>
          <HighGroundFirst alert={alert} out={out} />
          <AlertFactLines alert={alert} className="mb-2 text-[1.0625rem]" />

          {/* Metadata */}
          <div className="space-y-2 text-sm text-surface-600 mb-6">
            <div className="flex items-center gap-2">
              <Clock size={16} aria-hidden="true" />
              <time dateTime={new Date(alert.publishedAt).toISOString()}>
                {alert.changedAt === undefined
                  ? formatTimestamp(alert.publishedAt, language)
                  : t('alerts.changed', { time: formatTimestamp(alert.changedAt, language) })}
              </time>
            </div>
            {towns ? (
              <div className="flex items-center gap-2 font-semibold text-surface-900">
                <MapPin size={16} aria-hidden="true" />
                <span>{towns}</span>
              </div>
            ) : null}
            {alert.issuedBy && (
              <div className="flex items-center gap-2">
                <Building2 size={16} aria-hidden="true" />
                <span>{t('alerts.issuedBy', { issuer: alert.issuedBy })}</span>
              </div>
            )}
          </div>

          {/* Body */}
          {alert.overNote === undefined ? null : (
            <p className="m-0 mb-4 whitespace-pre-wrap rounded-2xl bg-surface-100 p-4 text-[1.0625rem] font-bold leading-relaxed text-surface-900">
              <OverWords alert={alert} />
            </p>
          )}
          <div>
            <p className="m-0 whitespace-pre-wrap text-[1.0625rem] leading-relaxed text-surface-900">
              {alert.body}
            </p>
          </div>
          {isCurrent ? (
            <>
              <SignalNote alert={alert} />
              <EmergencyCalls />
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
