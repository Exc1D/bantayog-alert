import { Link } from 'react-router-dom'
import { ChevronRight, Info, Siren } from 'lucide-react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { TownWatch } from '../../hooks/useTownWatch.js'
import { ChangedLine } from '../ChangedLine.js'
import { isOnlyNews, titleElsewhere, townsOf } from './town-status.js'

/** A red or amber sky always says why, and leads to the alert. A storm next door is news here too. */
function AlertRow({
  title,
  place,
  alert,
}: {
  title: string
  place?: string | undefined
  /** One for this very town, under a heading that says so. */
  alert?: AlertDoc
}) {
  const { t } = useLanguage()
  const isNews = alert !== undefined && isOnlyNews(alert)
  const Icon = isNews ? Info : Siren
  return (
    <Link
      to="/alerts"
      className={`flex min-h-[52px] items-center gap-2.5 px-3 py-2 large:px-2 leading-tight text-surface-900 no-underline ${isNews ? 'bg-surface-100' : 'bg-[#FFE9E3]'}`}
    >
      <Icon
        size={22}
        aria-hidden="true"
        className={`shrink-0 large:hidden ${isNews ? 'text-surface-700' : 'text-danger-600'}`}
      />
      <span className="min-w-0 flex-1 break-words">
        {alert ? (
          <ChangedLine alert={alert} />
        ) : (
          <span className="block text-[0.8125rem] font-bold text-danger-600">
            {place ? t('home.now.alertIn', { place }) : t('home.now.alertNearby')}
          </span>
        )}
        <span className="block text-[0.9375rem] font-bold">{title}</span>
        {alert?.facts?.[0] ? (
          <span className="block text-[0.9375rem] leading-snug">{alert.facts[0]}</span>
        ) : null}
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0 large:hidden" />
    </Link>
  )
}

/** An emergency in another town, with its name: nobody here is told to leave because of it. */
export const AlertElsewhere = ({ alert }: { alert: AlertDoc }) => (
  <AlertRow title={titleElsewhere(alert)} place={townsOf(alert)} />
)

/** As many as fit above the buttons for a report. The bell has all of them. */
const MOST_OTHERS = 3

/** What else holds in this town. The one on top may be for another barangay than theirs. */
export function OtherAlerts({ alerts }: { alerts: AlertDoc[] }) {
  const { t } = useLanguage()
  if (alerts.length === 0) return null
  return (
    <>
      <h2 className="m-0 mt-4 text-base font-bold leading-snug text-surface-900">
        {t('alerts.alsoTitle')}
      </h2>
      <ul className="m-0 mt-1.5 grid list-none grid-cols-1 gap-0.5 overflow-hidden rounded-2xl p-0">
        {alerts.slice(0, MOST_OTHERS).map((alert) => (
          <li key={alert.id}>
            <AlertRow title={alert.title} alert={alert} />
          </li>
        ))}
      </ul>
    </>
  )
}

/** What officials say about this town, or else about the next one. */
export function WatchRow({ watch, town }: { watch: TownWatch; town: string | undefined }) {
  const { t } = useLanguage()
  const { level, title, place } = watch
  if (!title) return null
  return (
    <AlertRow
      title={level === 'unsaid' ? t('home.now.noAllClear', { title }) : title}
      place={level === 'nearby' ? place : town}
    />
  )
}
