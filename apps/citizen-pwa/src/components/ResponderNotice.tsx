import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useFocusTrap } from '../hooks/useFocusTrap.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { markSeen, officeWordsId, readSeen } from '../lib/notice-seen.js'
import { getHazardTypePresentation } from '../utils/status-registry.js'
import type { MessageKey } from '../utils/translations.js'
import { Bantay } from '@bantayog/shared-ui/bantay'
import type { MyReport } from './MapTab/types.js'

const ON_THE_WAY: ReadonlySet<string> = new Set(['assigned', 'acknowledged', 'en_route'])

function changedAt(report: MyReport): number {
  return report.lastStatusAt ?? report.submittedAt
}

interface News {
  id: string
  at: number
  report: MyReport
  title: MessageKey
}

/** The office asking something comes first: somebody may depend on the answer. */
function newsOf(reports: MyReport[], seen: string[]): News | undefined {
  const isNew = ({ id }: News) => !seen.includes(id)
  const byTime = (a: News, b: News) => b.at - a.at
  const wrote = reports.flatMap((report): News[] =>
    report.officeWroteAt
      ? [
          {
            ...{ id: officeWordsId(report), at: report.officeWroteAt, report },
            title: 'notice.officeTitle',
          },
        ]
      : [],
  )
  const onTheWay = reports
    .filter(({ status }) => ON_THE_WAY.has(status))
    .map(
      (report): News => ({
        ...{ id: report.publicRef, at: changedAt(report), report },
        title: 'notice.respondersTitle',
      }),
    )
  return wrote.filter(isNew).sort(byTime)[0] ?? onTheWay.filter(isNew).sort(byTime)[0]
}

/** What the reporter is waiting for, once each, on whatever tab they are on. */
export function ResponderNotice({ reports }: { reports: MyReport[] }) {
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const cardRef = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(readSeen)
  const news = newsOf(reports, seen)
  useFocusTrap(cardRef, news !== undefined)
  if (!news) return null
  const { id, report, title } = news

  const close = (): void => {
    setSeen(markSeen(id))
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
          {t(title)}
        </h2>
        <p className="m-0 mt-1 text-base leading-snug">
          {title === 'notice.officeTitle' ? t('notice.officeBody', { hazard }) : null}
          {title === 'notice.officeTitle'
            ? null
            : report.municipalityLabel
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
          {t(title === 'notice.officeTitle' ? 'notice.officeRead' : 'common.viewReport')}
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
