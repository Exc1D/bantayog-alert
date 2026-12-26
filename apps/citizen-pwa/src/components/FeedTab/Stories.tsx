import { Link } from 'react-router-dom'
import { BadgeCheck, Megaphone } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { usePublicIncidents } from '../../hooks/usePublicIncidents.js'
import { compactTimeKey } from '../../lib/time-ago.js'
import { placeName } from '../../utils/place-name.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import { byNews } from '../HomeTab/HappeningList.js'
import type { PublicIncident } from '../MapTab/types.js'

const MAX_STORIES = 8

const CARD_CLASS =
  'relative flex h-44 w-28 short:h-36 short:w-24 shrink-0 snap-start flex-col justify-end overflow-hidden rounded-2xl p-2.5 no-underline'

function Story({ incident, now }: { incident: PublicIncident; now: number }) {
  const { t } = useLanguage()
  const hazard = getHazardTypePresentation(incident.reportType)
  const photo = incident.featuredMediaUrls?.[0]
  const ago = compactTimeKey(incident.submittedAt, now)
  const time = t(ago.key, { count: ago.count })
  const place = placeName(incident)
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
          <hazard.icon size={104} className="absolute -right-5 top-7 opacity-25" />
        )}
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/75 to-black/0"
        />
        <span
          className="absolute left-2 top-2 flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-solid border-white"
          style={{ backgroundColor: hazard.colorToken }}
        >
          <hazard.icon size={20} />
        </span>
        <span className="relative font-display text-lg font-extrabold leading-none">
          {t(hazard.labelKey)}
        </span>
        <span className="relative mt-1 line-clamp-2 text-[0.8125rem] font-semibold leading-tight">
          {place}, {time}
        </span>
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
        <li>
          <Link
            to="/report"
            className={`${CARD_CLASS} items-center justify-center bg-[#FFE9E3] text-center text-surface-900`}
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-danger-600 text-white">
              <Megaphone size={26} aria-hidden="true" />
            </span>
            <span className="mt-3 text-[0.9375rem] font-bold leading-tight">
              {t('feed.reportCard')}
            </span>
          </Link>
        </li>
        {stories.map((incident) => (
          <Story key={incident.id} incident={incident} now={now} />
        ))}
      </ul>
    </section>
  )
}
