import { useState } from 'react'
import { LocateFixed, Map as MapIcon, Navigation, type LucideIcon } from 'lucide-react'
import { CAMARINES_NORTE_BARANGAYS } from '@bantayog/shared-validators'
import { useGpsLocation } from '../../hooks/useGpsLocation.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { getAutoLocationEnabled } from '../../lib/userSettings.js'
import { useRememberedAnswers } from '../../lib/visit-store.js'
import type { MessageKey } from '../../utils/translations.js'
import { FIELD_CLASS } from '../field-class.js'
import { MUNICIPALITY_LABELS, MUNI_LABELS_SORTED } from './location-constants.js'
import {
  choiceOf,
  nearestTown,
  type PlaceAnswer,
  type PlaceChoice,
  type ReportPlace,
} from './place.js'

const LABEL_CLASS = 'block text-base font-bold text-surface-900'

const CHOICES: readonly { choice: PlaceChoice; label: MessageKey; icon: LucideIcon }[] = [
  { choice: 'here', label: 'place.here', icon: LocateFixed },
  { choice: 'near', label: 'place.near', icon: Navigation },
  { choice: 'elsewhere', label: 'place.elsewhere', icon: MapIcon },
]

interface Place {
  answer: PlaceAnswer
  /** Why the phone's own location cannot be used; the town is asked instead. */
  gpsProblem: MessageKey | null
  isFinding: boolean
  choose: (choice: PlaceChoice) => void
  change: (part: Partial<Pick<PlaceAnswer, 'townId' | 'barangay' | 'landmark'>>) => void
}

interface PlaceDetails {
  picked: PlaceChoice | null
  townId: string
  barangay: string
  landmark: string
}

function detailsOf(place: ReportPlace | undefined): PlaceDetails {
  return {
    picked: place ? choiceOf(place) : null,
    townId: place?.municipalityId ?? '',
    barangay: place?.barangayId ?? '',
    landmark: place?.nearestLandmark ?? '',
  }
}

export function usePlace(initial?: ReportPlace): Place {
  const [{ picked, ...details }, change] = useRememberedAnswers('place', detailsOf(initial))
  // After a reload, look again when the answer given before needs it.
  const [canLook] = useState(
    () => picked === 'here' || picked === 'near' || getAutoLocationEnabled(),
  )
  const gps = useGpsLocation(!initial && canLook)

  const earlier = initial?.locationMethod === 'gps' ? initial.location : null
  const found = gps.location ?? earlier
  const isOutside = found !== null && nearestTown(found) === null
  const isReady = found !== null && !isOutside
  const gpsError = gps.isLoading ? null : gps.locationError
  const gpsProblem = isOutside ? 'place.outside' : gpsError

  return {
    answer: {
      choice: gpsProblem ? 'elsewhere' : picked,
      gps: isReady ? found : null,
      ...details,
    },
    gpsProblem: picked === 'elsewhere' ? null : gpsProblem,
    isFinding: gps.isLoading && picked !== 'elsewhere',
    choose: (choice) => {
      change({ picked: choice })
      if (choice !== 'elsewhere' && !gps.isLoading && !isReady) void gps.attemptGps()
    },
    change,
  }
}

function PlaceStatus({ place: { answer, gpsProblem, isFinding } }: { place: Place }) {
  const { t } = useLanguage()
  const town = answer.gps && nearestTown(answer.gps)?.label
  const message = gpsProblem
    ? t(gpsProblem)
    : isFinding
      ? t('place.finding')
      : town && answer.choice !== 'elsewhere'
        ? t('place.found', { town })
        : null
  return (
    <p
      role="status"
      className={`m-0 text-base font-bold leading-snug empty:hidden ${gpsProblem ? 'text-danger-600' : 'text-surface-900'}`}
    >
      {message}
    </p>
  )
}

/** "Where is it?" answered the way people say it, not in coordinates. */
export function PlacePicker({ place }: { place: Place }) {
  const { t } = useLanguage()
  const { answer, choose, change } = place
  return (
    <div id="ask-place" className="grid grid-cols-1 gap-3">
      <PlaceStatus place={place} />
      {CHOICES.map(({ choice, label, icon: Icon }) => {
        const isChosen = answer.choice === choice
        return (
          <button
            key={choice}
            type="button"
            aria-pressed={isChosen}
            onClick={() => {
              choose(choice)
            }}
            className={`flex min-h-16 items-center gap-3 rounded-2xl border-0 px-4 py-2 text-left text-[1.0625rem] font-bold leading-tight ${
              isChosen
                ? 'bg-surface-900 text-white'
                : 'bg-surface-100 text-surface-900 active:bg-surface-200'
            }`}
          >
            <Icon size={26} aria-hidden="true" className="shrink-0" />
            {t(label)}
          </button>
        )
      })}
      {answer.choice === 'elsewhere' ? (
        <TownFields townId={answer.townId} barangay={answer.barangay} onChange={change} />
      ) : null}
      {answer.choice ? (
        <label className={`mt-2 ${LABEL_CLASS}`}>
          {t('area.landmark')}
          <input
            type="text"
            value={answer.landmark}
            onChange={(event) => {
              change({ landmark: event.target.value })
            }}
            placeholder={t('area.landmarkPlaceholder')}
            maxLength={200}
            className={FIELD_CLASS}
          />
        </label>
      ) : null}
    </div>
  )
}

function TownFields({
  townId,
  barangay,
  onChange,
}: {
  townId: string
  barangay: string
  onChange: Place['change']
}) {
  const { t } = useLanguage()
  const town = MUNICIPALITY_LABELS[townId]
  const barangays = CAMARINES_NORTE_BARANGAYS.filter(({ municipality }) => municipality === town)
    .map(({ name }) => name)
    .sort((a, b) => a.localeCompare(b))
  return (
    <div id="ask-town" className="mt-2 grid grid-cols-2 gap-3">
      <label className={LABEL_CLASS}>
        {t('area.municipality')}
        <select
          value={townId}
          onChange={(event) => {
            onChange({ townId: event.target.value, barangay: '' })
          }}
          className={FIELD_CLASS}
        >
          <option value="">{t('area.selectMunicipality')}</option>
          {MUNI_LABELS_SORTED.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        {t('area.barangay')}
        <select
          value={barangay}
          disabled={!town}
          onChange={(event) => {
            onChange({ barangay: event.target.value })
          }}
          className={`${FIELD_CLASS} disabled:bg-surface-100 disabled:text-surface-700`}
        >
          <option value="">{t('area.selectBarangay')}</option>
          {barangays.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
