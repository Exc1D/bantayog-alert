import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useFocusTrap } from '../hooks/useFocusTrap.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { readFromPhone, saveToPhone } from '../lib/phone-store.js'
import { getHazardTypePresentation } from '../utils/status-registry.js'
import { Bantay } from '@bantayog/shared-ui/bantay'
import type { MyReport } from './MapTab/types.js'

const STORAGE_KEY = 'bantayog_responder_notice_seen'

const ON_THE_WAY: ReadonlySet<string> = new Set(['assigned', 'acknowledged', 'en_route'])

function changedAt(report: MyReport): number {
  return report.lastStatusAt ?? report.submittedAt
}

function readSeenRefs(): string[] {
  const saved = readFromPhone(STORAGE_KEY)
  return Array.isArray(saved) ? saved.filter((ref) => typeof ref === 'string') : []
}

/** Good news the reporter is waiting for, once per report, on whatever tab they are on. */
export function ResponderNotice({ reports }: { reports: MyReport[] }) {
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const cardRef = useRef<HTMLDivElement>(null)
  const [seenRefs, setSeenRefs] = useState(readSeenRefs)
  const report = reports
    .filter(({ publicRef, status }) => ON_THE_WAY.has(status) && !seenRefs.includes(publicRef))
    .sort((a, b) => changedAt(b) - changedAt(a))[0]
  useFocusTrap(cardRef, report !== undefined)
  if (!report) return null

  const close = (): void => {
    const next = [...seenRefs, report.publicRef].slice(-20)
    setSeenRefs(next)
    saveToPhone(STORAGE_KEY, next)
  }
  const hazard = t(getHazardTypePresentation(report.reportType).labelKey)
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-surface-900/60 p-4">
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="responder-notice-title"
        lang={language}
        className="w-full max-w-sm rounded-[26px] bg-white p-5 text-center text-surface-900"
      >
        <Bantay mood="alert" className="mx-auto block h-32 w-auto" />
        <h2
          id="responder-notice-title"
          className="m-0 mt-2 font-display text-[1.6875rem] font-extrabold leading-tight"
        >
          {t('notice.respondersTitle')}
        </h2>
        <p className="m-0 mt-1 text-base leading-snug">
          {report.municipalityLabel
            ? t('notice.assignedIn', { hazard, place: report.municipalityLabel })
            : t('notice.assigned', { hazard })}
        </p>
        <button
          type="button"
          className="btn btn--primary btn--full mt-4"
          onClick={() => {
            close()
            void navigate(`/track/${encodeURIComponent(report.publicRef)}`)
          }}
        >
          {t('common.viewReport')}
        </button>
        <button
          type="button"
          onClick={close}
          className="mt-1 min-h-11 w-full border-0 bg-transparent text-base font-bold text-surface-900"
        >
          {t('common.close')}
        </button>
      </div>
    </div>
  )
}
