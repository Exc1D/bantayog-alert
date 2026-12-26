import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { useFocusTrap } from '../hooks/useFocusTrap.js'
import { useLanguage } from '../hooks/useLanguage.js'
import type { useWithdrawReport } from '../hooks/useWithdrawReport.js'
import { getHazardTypePresentation } from '../utils/status-registry.js'

/** "Are you sure?" before a report is withdrawn. Shown while a report is being asked about. */
export function DeleteSheet({ withdrawal }: { withdrawal: ReturnType<typeof useWithdrawReport> }) {
  const { asking, cancel: onCancel, confirm } = withdrawal
  const sheetRef = useRef<HTMLDivElement>(null)
  const { language, t } = useLanguage()
  useFocusTrap(sheetRef, asking !== null)

  if (!asking || typeof document === 'undefined') return null

  return createPortal(
    <div lang={language} className="fixed inset-0" style={{ zIndex: 9999 }}>
      <div
        className="absolute inset-0 bg-surface-900/60"
        onClick={onCancel}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel()
        }}
        tabIndex={0}
        role="button"
        aria-label={t('withdraw.close')}
      />
      <div
        ref={sheetRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        className="absolute bottom-0 left-0 right-0 max-h-[70svh] bg-white rounded-t-3xl p-5 shadow-2xl
          animate-[reveal-slide-up_0.3s_cubic-bezier(0.32,0.72,0,1)_forwards]
          motion-reduce:animate-none motion-reduce:translate-y-0"
      >
        <div className="flex justify-center mb-4">
          <div className="w-8 h-1 rounded-full bg-surface-300" />
        </div>

        <h2
          id="delete-title"
          className="m-0 font-display text-2xl font-extrabold leading-tight text-surface-900"
        >
          {t('withdraw.title')}
        </h2>
        <p className="m-0 mt-2 text-[0.9375rem] leading-snug text-surface-900">
          {t('withdraw.body')}
        </p>
        <p className="m-0 mt-4 rounded-2xl bg-surface-100 px-4 py-3 text-base font-bold text-surface-900">
          {t(getHazardTypePresentation(asking.reportType).labelKey)}
          <span className="block text-sm font-normal">{asking.publicRef}</span>
        </p>
        <button
          type="button"
          onClick={() => {
            void confirm()
          }}
          className="btn btn--red btn--full mt-5"
        >
          {t('withdraw.confirm')}
        </button>
        <button type="button" onClick={onCancel} className="btn btn--secondary btn--full mt-3">
          {t('withdraw.keep')}
        </button>
      </div>
    </div>,
    document.body,
  )
}
