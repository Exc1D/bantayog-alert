import { Link } from 'react-router-dom'
import { BadgeCheck } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { usePublicIncidents } from '../../hooks/usePublicIncidents.js'
import { compactTimeKey } from '../../lib/time-ago.js'
import { placeName } from '../../utils/place-name.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import { byNews } from '../HomeTab/HappeningList.js'
import type { PublicIncident } from '../MapTab/types.js'

const MAX_STORIES = 8

const CARD_CLASS =
  'relative flex h-36 w-32 short:h-28 shrink-0 snap-start flex-col justify-end overflow-hidden rounded-2xl p-2.5 no-underline'

function Story({
  incident,
  now,
  isOneTown,
}: {
  incident: PublicIncident
  now: number
  isOneTown: boolean
}) {
  const { t } = useLanguage()
  const hazard = getHazardTypePresentation(incident.reportType)
  const photo = incident.featuredMediaUrls?.[0]
  const ago = compactTimeKey(incident.submittedAt, now)
  const time = t(ago.key, { count: ago.count })
  const place = placeName(incident)
  // The tab already says which town this is.
  const shortPlace = isOneTown ? place.replace(`, ${incident.municipalityLabel}`, '') : place
  return (
    <li>
      <Link
        to={`/map?municipality=${encodeURIComponent(incident.municipalityLabel)}&pin=${encodeURIComponent(incident.id)}`}
        aria-label={t('feed.checkedAria', { hazard: t(hazard.labelKey), place, time })}
        className={`${CARD_CLASS} text-white`}
        style={{ backgroundColor: hazard.colorToken }}
      >
        {photo ? (
          <img
            src={photo}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <hazard.icon size={92} className="absolute -right-4 -top-2 opacity-30" />
        )}
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/75 to-black/0"
        />
        {photo ? (
          <span
            className="absolute left-2 top-2 flex h-8 w-8 items-center justify-center rounded-full"
            style={{ backgroundColor: hazard.colorToken }}
          >
            <hazard.icon size={18} />
          </span>
        ) : null}
        <span className="relative font-display text-base font-extrabold leading-none">
          {t(hazard.labelKey)}
        </span>
        <span className="relative mt-1 truncate text-[0.8125rem] font-semibold leading-tight">
          {shortPlace}
        </span>
        <span className="relative text-[0.8125rem] font-semibold leading-tight">{time}</span>
      </Link>
    </li>
  )
}

/** Reports that staff have checked, as a row of story cards above what neighbors say. */
export function Stories({ town, now }: { town: string; now: number }) {
  const { t } = useLanguage()
  const { incidents } = usePublicIncidents({ municipality: town }, 1)
  const stories = [...incidents].sort(byNews).slice(0, MAX_STORIES)
  if (stories.length === 0) return null
  return (
    <section aria-labelledby="feed-stories" className="bg-white py-3">
      <h2
        id="feed-stories"
        className="m-0 flex items-center gap-1.5 px-4 text-base font-bold text-surface-900"
      >
        <BadgeCheck size={20} aria-hidden="true" className="text-brand-600" />
        {t('feed.checked')}
      </h2>
      <ul className="m-0 mt-2 flex snap-x list-none gap-2 overflow-x-auto scroll-px-4 px-4 py-0.5">
        {stories.map((incident) => (
          <Story key={incident.id} incident={incident} now={now} isOneTown={town !== ''} />
        ))}
      </ul>
    </section>
  )
}
