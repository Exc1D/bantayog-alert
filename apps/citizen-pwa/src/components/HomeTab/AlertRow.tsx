import { Link } from 'react-router-dom'
import { ChevronRight, Siren } from 'lucide-react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { TownWatch } from '../../hooks/useTownWatch.js'
import { titleElsewhere, townsOf } from './town-status.js'

/** A red or amber sky always says why, and leads to the alert. A storm next door is news here too. */
function AlertRow({
  title,
  fact,
  place,
}: {
  title: string
  /** For whom, when the title only counts them. */
  fact?: string | undefined
  place?: string | undefined
}) {
  const { t } = useLanguage()
  return (
    <Link
      to="/alerts"
      className="flex min-h-[52px] items-center gap-2.5 bg-[#FFE9E3] px-3 py-2 leading-tight text-surface-900 no-underline"
    >
      <Siren size={22} aria-hidden="true" className="shrink-0 text-danger-600" />
      <span className="min-w-0 flex-1">
        <span className="block text-[0.8125rem] font-bold text-danger-600">
          {place ? t('home.now.alertIn', { place }) : t('home.now.alertNearby')}
        </span>
        <span className="block text-[0.9375rem] font-bold">{title}</span>
        {fact ? <span className="block text-[0.9375rem] leading-snug">{fact}</span> : null}
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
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
export function OtherAlerts({ alerts, place }: { alerts: AlertDoc[]; place: string }) {
  if (alerts.length === 0) return null
  return (
    <ul className="m-0 mt-3 grid list-none gap-0.5 overflow-hidden rounded-2xl p-0">
      {alerts.slice(0, MOST_OTHERS).map((alert) => (
        <li key={alert.id}>
          <AlertRow title={alert.title} fact={alert.facts?.[0]} place={place || undefined} />
        </li>
      ))}
    </ul>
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
