import { useState, type ReactNode } from 'react'
import {
  Ban,
  ChevronDown,
  CircleCheck,
  Clock,
  Navigation,
  Phone,
  type LucideIcon,
} from 'lucide-react'
import {
  sheltersOf,
  townNumbersOf,
  type Shelter,
  type ShelterState,
} from '@bantayog/shared-validators'
import { useLanguage } from '../hooks/useLanguage.js'
import { useIsOffline } from '../hooks/useIsOffline.js'
import { useTownRecord } from '../hooks/useTownRecord.js'
import { relativeTimeKey } from '../lib/time-ago.js'
import type { MessageKey } from '../utils/translations.js'
import { MUNICIPALITY_LABELS } from './SubmitReportForm/location-constants.js'

const TITLE_CLASS =
  'm-0 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900 text-balance'

interface Badge {
  labelKey: MessageKey
  className: string
  Icon: LucideIcon
}

const PLAIN = 'border-2 border-surface-400 bg-white text-surface-900'
const STATE: Record<ShelterState, Badge> = {
  open: { labelKey: 'help.open', className: 'bg-[#1F6B3A] text-white', Icon: CircleCheck },
  full: { labelKey: 'help.full', className: 'bg-[#FFE27A] text-surface-900', Icon: Ban },
  ready: { labelKey: 'help.ready', className: PLAIN, Icon: Clock },
}

/** In an emergency it should be open already, so this must not read as an invitation. */
const NOT_YET: Badge = { ...STATE.ready, labelKey: 'help.notYet' }

/** A door that opened this long ago may have closed again. */
const OLD_MS = 12 * 60 * 60_000
const WHEN = { hour: 'numeric', minute: '2-digit' } as const

function whenSaid(at: number): string {
  const isToday = new Date(at).toDateString() === new Date().toDateString()
  return new Intl.DateTimeFormat('en-PH', {
    ...WHEN,
    ...(!isToday && { month: 'short', day: 'numeric' }),
  }).format(at)
}

/** Without internet, or after a long time, we only know how it was. */
function useIsUnsure(): (place: Shelter) => boolean {
  const isOffline = useIsOffline()
  return ({ updatedAt }) => isOffline || Date.now() - updatedAt > OLD_MS
}

function mapLink({ name, landmark, barangay, location }: Shelter, town: string): string {
  const place = location
    ? `${String(location.lat)},${String(location.lng)}`
    : [name, landmark, barangay, town, 'Camarines Norte'].filter(Boolean).join(', ')
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`
}

function StateBadge({ place, isEmergency }: { place: Shelter; isEmergency: boolean }) {
  const { t } = useLanguage()
  const isUnsure = useIsUnsure()(place)
  const isOpen = place.state === 'open'
  const { labelKey, className, Icon } =
    place.state === 'ready' && isEmergency ? NOT_YET : STATE[place.state]
  return (
    <p
      className={`m-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-base font-bold leading-snug ${isOpen && isUnsure ? PLAIN : className}`}
    >
      {isOpen && isUnsure ? (
        <>
          <Clock size={18} aria-hidden="true" className="shrink-0" />
          {t('help.wasOpen', { when: whenSaid(place.updatedAt) })}
        </>
      ) : (
        <>
          <Icon size={18} aria-hidden="true" className="shrink-0" />
          {t(labelKey)}
        </>
      )}
    </p>
  )
}

function WayThere({ place, town }: { place: Shelter; town: string }) {
  const { t } = useLanguage()
  const isOffline = useIsOffline()
  const isUnsure = useIsUnsure()(place)
  return (
    <>
      {isUnsure ? (
        <p className="m-0 mt-2 text-base font-semibold leading-snug">{t('help.mayHaveChanged')}</p>
      ) : null}
      <a
        href={mapLink(place, town)}
        target="_blank"
        rel="noreferrer"
        aria-label={t('help.showWayTo', { name: place.name })}
        className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-surface-300 bg-white px-4 py-1.5 text-center text-[1.0625rem] font-bold leading-tight text-surface-900 no-underline active:bg-surface-100"
      >
        <Navigation size={20} aria-hidden="true" className="shrink-0 text-primary-600" />
        {t('help.showWay')}
      </a>
      {isOffline ? (
        <p className="m-0 mt-2 text-[0.9375rem] leading-snug">{t('help.mapNeedsNet')}</p>
      ) : null}
    </>
  )
}

const whereIs = ({ landmark, barangay }: Shelter) => [landmark, barangay].filter(Boolean).join(', ')

function Place({
  place,
  town,
  isEmergency,
}: {
  place: Shelter
  town: string
  isEmergency: boolean
}) {
  const { t } = useLanguage()
  const { name, state, note, updatedAt } = place
  const said = relativeTimeKey(updatedAt)
  const where = whereIs(place)
  return (
    <li className="rounded-3xl bg-surface-100 p-4 text-surface-900">
      <StateBadge place={place} isEmergency={isEmergency} />
      <p className="m-0 mt-2 font-display text-[1.3125rem] font-extrabold leading-tight">{name}</p>
      {where ? <p className="m-0 mt-1 text-base leading-snug">{where}</p> : null}
      {note ? <p className="m-0 mt-1 text-base font-semibold leading-snug">{note}</p> : null}
      <p className="m-0 mt-1 text-sm text-surface-700">
        {t('help.saidAt', { time: t(said.key, { count: said.count }) })}
      </p>
      {/* Nobody should walk through a storm to a closed or a full door. */}
      {state === 'open' ? <WayThere place={place} town={town} /> : null}
    </li>
  )
}

const BIG_WAY =
  'chunky mt-3 flex min-h-14 flex-col items-center justify-center rounded-2xl bg-surface-900 px-4 pb-2.5 pt-1.5 text-center text-white no-underline'
const PLACES_ID = 'places-title'

/** The one tap that matters after an order to leave. */
export function GoThere({ townId }: { townId: string | undefined }) {
  const { t } = useLanguage()
  const isUnsure = useIsUnsure()
  const open = sheltersOf(useTownRecord(townId)).filter(({ state }) => state === 'open')
  const [place] = open
  if (!place) {
    return (
      <p className="m-0 mt-3 rounded-2xl bg-[#FFE9E3] px-4 py-3 text-[1.0625rem] font-bold leading-snug text-surface-900">
        {t('help.askWhere')}
      </p>
    )
  }
  if (open.length > 1) {
    return (
      <a
        href={`#${PLACES_ID}`}
        onClick={(event) => {
          // The address bar belongs to the router.
          event.preventDefault()
          document.getElementById(PLACES_ID)?.scrollIntoView({ block: 'start' })
        }}
        className={BIG_WAY}
      >
        <span className="text-[1.0625rem] font-bold leading-tight">
          {t('help.seeOpen', { count: open.length })}
        </span>
      </a>
    )
  }
  const state = isUnsure(place)
    ? t('help.wasOpen', { when: whenSaid(place.updatedAt) })
    : t('help.open')
  return (
    <a
      href={mapLink(place, MUNICIPALITY_LABELS[townId ?? ''] ?? '')}
      target="_blank"
      rel="noreferrer"
      className={BIG_WAY}
    >
      <span className="text-[1.0625rem] font-bold leading-tight">
        {t('help.goTo', { name: place.name })}
      </span>
      <span className="text-[0.9375rem] leading-tight">
        {[state, place.landmark ?? place.barangay].filter(Boolean).join('. ')}
      </span>
    </a>
  )
}

/** What to say before the list, or instead of it. Never that a place is open when we do not know. */
function adviceFor(shelters: Shelter[], townId: string | undefined): MessageKey | null {
  if (!townId) return 'help.pickTown'
  if (shelters.length === 0) return 'help.noneListed'
  return shelters.some(({ state }) => state === 'open') ? null : 'help.noneOpen'
}

/** Enough to choose from on a calm day, without hiding the rest of the page. */
const AT_FIRST = 3

/** Every open door shows at once. The others only tell people not to go there. */
function atFirst(shelters: Shelter[], isEmergency: boolean): Shelter[] {
  const open = shelters.filter(({ state }) => state === 'open')
  return isEmergency && open.length > 0 ? open : shelters.slice(0, AT_FIRST)
}

function moreWords(hidden: Shelter[], t: ReturnType<typeof useLanguage>['t']): string {
  const count = (state: ShelterState) => hidden.filter((one) => one.state === state).length
  const parts = [
    count('full') > 0 && t('help.moreFull', { count: count('full') }),
    count('ready') > 0 && t('help.moreReady', { count: count('ready') }),
  ].filter(Boolean)
  const more = t('help.more', { count: hidden.length })
  return count('open') > 0 ? more : `${more}: ${parts.join(', ')}`
}

interface PlacesProps {
  townId: string | undefined
  isEmergency: boolean
}

function Places({
  title,
  advice,
  children,
}: {
  title: string
  advice: MessageKey | null
  children?: ReactNode
}) {
  const { t } = useLanguage()
  return (
    <section aria-labelledby={PLACES_ID}>
      <h2 id={PLACES_ID} className={`${TITLE_CLASS} scroll-mt-4`}>
        {title}
      </h2>
      {advice ? (
        <p className="m-0 mt-2 text-[1.0625rem] font-semibold leading-snug text-surface-900">
          {t(advice)}
        </p>
      ) : null}
      {children}
    </section>
  )
}

/** Evacuation centers, as the town's office says it. On a calm day it is good to know them already. */
function OpenPlaces({ townId, isEmergency }: PlacesProps) {
  const { t } = useLanguage()
  const [isWhole, setIsWhole] = useState(false)
  const shelters = sheltersOf(useTownRecord(townId))
  const town = MUNICIPALITY_LABELS[townId ?? ''] ?? ''
  const advice = isEmergency ? adviceFor(shelters, townId) : null
  if (shelters.length === 0 && !isEmergency) return null
  const shown = isWhole ? shelters : atFirst(shelters, isEmergency)
  const hidden = shelters.filter((one) => !shown.includes(one))
  return (
    <Places title={town ? t('help.goTitleTown', { town }) : t('help.goTitle')} advice={advice}>
      <ul className="m-0 mt-3 grid list-none grid-cols-1 gap-3 p-0 empty:hidden">
        {shown.map((place) => (
          <Place key={place.id} place={place} town={town} isEmergency={isEmergency} />
        ))}
      </ul>
      {hidden.length > 0 ? (
        <button
          type="button"
          onClick={() => {
            setIsWhole(true)
          }}
          className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-surface-300 bg-white px-4 text-base font-bold text-surface-900 active:bg-surface-100"
        >
          {moreWords(hidden, t)}
          <ChevronDown size={20} aria-hidden="true" />
        </button>
      ) : null}
    </Places>
  )
}

/** From the sea only a high place helps, and the office does not say here which ones are. */
export function PlacesToGo({
  isHighGround = false,
  ...places
}: PlacesProps & { isHighGround?: boolean }) {
  const { t } = useLanguage()
  if (!isHighGround) return <OpenPlaces {...places} />
  return <Places title={t('alerts.highGroundNow')} advice="help.askHighGround" />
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
