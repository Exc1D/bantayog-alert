import { useState } from 'react'
import { ChevronDown, Navigation, Phone } from 'lucide-react'
import {
  sheltersOf,
  townNumbersOf,
  type Shelter,
  type ShelterState,
} from '@bantayog/shared-validators'
import { useLanguage } from '../hooks/useLanguage.js'
import { useTownRecord } from '../hooks/useTownRecord.js'
import { relativeTimeKey } from '../lib/time-ago.js'
import type { MessageKey } from '../utils/translations.js'
import { MUNICIPALITY_LABELS } from './SubmitReportForm/location-constants.js'

const TITLE_CLASS =
  'm-0 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900 text-balance'

const STATE: Record<ShelterState, { labelKey: MessageKey; className: string }> = {
  open: { labelKey: 'help.open', className: 'bg-[#1F6B3A] text-white' },
  full: { labelKey: 'help.full', className: 'bg-[#FFE27A] text-surface-900' },
  ready: {
    labelKey: 'help.ready',
    className: 'border-2 border-surface-300 bg-white text-surface-900',
  },
}

function mapLink({ name, landmark, barangay, location }: Shelter, town: string): string {
  const place = location
    ? `${String(location.lat)},${String(location.lng)}`
    : [name, landmark, barangay, town, 'Camarines Norte'].filter(Boolean).join(', ')
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`
}

function Place({ place, town }: { place: Shelter; town: string }) {
  const { t } = useLanguage()
  const { name, state, barangay, landmark, note, updatedAt } = place
  const said = relativeTimeKey(updatedAt)
  const where = [landmark, barangay].filter(Boolean).join(', ')
  return (
    <li className="rounded-3xl bg-surface-100 p-4 text-surface-900">
      <p
        className={`m-0 inline-block rounded-full px-3 py-1 text-sm font-bold ${STATE[state].className}`}
      >
        {t(STATE[state].labelKey)}
      </p>
      <p className="m-0 mt-2 font-display text-[1.3125rem] font-extrabold leading-tight">{name}</p>
      {where ? <p className="m-0 mt-1 text-base leading-snug">{where}</p> : null}
      {note ? <p className="m-0 mt-1 text-base font-semibold leading-snug">{note}</p> : null}
      <p className="m-0 mt-1 text-sm text-surface-700">
        {t('help.saidAt', { time: t(said.key, { count: said.count }) })}
      </p>
      {/* Nobody should walk through a storm to a closed or a full door. */}
      {state === 'open' ? (
        <a
          href={mapLink(place, town)}
          target="_blank"
          rel="noreferrer"
          aria-label={t('help.showWayTo', { name })}
          className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-surface-300 bg-white px-4 py-1.5 text-center text-[1.0625rem] font-bold leading-tight text-surface-900 no-underline active:bg-surface-100"
        >
          <Navigation size={20} aria-hidden="true" className="shrink-0 text-primary-600" />
          {t('help.showWay')}
        </a>
      ) : null}
    </li>
  )
}

/** What to say before the list, or instead of it. Never that a place is open when we do not know. */
function adviceFor(shelters: Shelter[], townId: string | undefined): MessageKey | null {
  if (!townId) return 'help.pickTown'
  if (shelters.length === 0) return 'help.noneListed'
  return shelters.some(({ state }) => state === 'open') ? null : 'help.noneOpen'
}

/** Evacuation centers, as the town's office says it. On a calm day it is good to know them already. */
export function PlacesToGo({
  townId,
  isEmergency,
  atFirst = 3,
}: {
  townId: string | undefined
  isEmergency: boolean
  /** How many show before a tap: enough to choose from, without hiding the rest of the page. */
  atFirst?: number
}) {
  const { t } = useLanguage()
  const [isWhole, setIsWhole] = useState(false)
  const shelters = sheltersOf(useTownRecord(townId))
  const town = MUNICIPALITY_LABELS[townId ?? ''] ?? ''
  const advice = isEmergency ? adviceFor(shelters, townId) : null
  if (shelters.length === 0 && !isEmergency) return null
  const shown = isWhole ? shelters : shelters.slice(0, atFirst)
  return (
    <section aria-labelledby="places-title">
      <h2 id="places-title" className={TITLE_CLASS}>
        {town ? t('help.goTitleTown', { town }) : t('help.goTitle')}
      </h2>
      {advice ? (
        <p className="m-0 mt-2 text-[1.0625rem] font-semibold leading-snug text-surface-900">
          {t(advice)}
        </p>
      ) : null}
      <ul className="m-0 mt-3 grid list-none grid-cols-1 gap-3 p-0">
        {shown.map((place) => (
          <Place key={place.id} place={place} town={town} />
        ))}
      </ul>
      {shown.length < shelters.length ? (
        <button
          type="button"
          onClick={() => {
            setIsWhole(true)
          }}
          className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-surface-300 bg-white px-4 text-base font-bold text-surface-900 active:bg-surface-100"
        >
          {t('help.showAll', { count: shelters.length })}
          <ChevronDown size={20} aria-hidden="true" />
        </button>
      ) : null}
    </section>
  )
}

/** Police, fire, hospital. 911 and the hotline of the town stand with the alert. */
export function MoreNumbers({ townId }: { townId: string | undefined }) {
  const { t } = useLanguage()
  const numbers = townNumbersOf(useTownRecord(townId))
  if (numbers.length === 0) return null
  return (
    <section aria-labelledby="numbers-title">
      <h2 id="numbers-title" className={TITLE_CLASS}>
        {t('help.callTitle', { town: MUNICIPALITY_LABELS[townId ?? ''] ?? '' })}
      </h2>
      <ul className="m-0 mt-3 grid list-none grid-cols-1 gap-2 p-0">
        {numbers.map(({ id, name, phone }) => (
          <li key={id}>
            <a
              href={`tel:${phone.replace(/[^\d+]/g, '')}`}
              aria-label={t('help.call', { name })}
              className="flex min-h-14 items-center gap-3 rounded-2xl bg-surface-100 px-4 py-2 text-surface-900 no-underline active:brightness-95"
            >
              <Phone size={20} aria-hidden="true" className="shrink-0 text-danger-600" />
              <span className="min-w-0">
                <span className="block text-[1.0625rem] font-bold leading-tight">{name}</span>
                <span className="block text-[0.9375rem] tabular-nums text-surface-700">
                  {phone}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
