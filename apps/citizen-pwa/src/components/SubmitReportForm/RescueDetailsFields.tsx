import { Minus, Plus } from 'lucide-react'
import {
  MAX_PEOPLE_NEEDING_HELP,
  peoplePositionSchema,
  vulnerableGroupSchema,
  type PeoplePosition,
  type VulnerableGroup,
} from '@bantayog/shared-validators'
import type { RescueDetails } from '../../services/rescue-details.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

interface Props {
  value: RescueDetails
  onChange: (value: RescueDetails) => void
  /** Shown when the reporter is not with the people: where to set their location. */
  locationHintKey?: MessageKey
}

const chip = (selected: boolean) =>
  `min-h-11 rounded-xl border-2 px-3 text-sm font-semibold transition-all active:scale-[0.98] ${
    selected
      ? 'border-danger-500 bg-danger-500 text-white'
      : 'border-surface-200 bg-white text-surface-700'
  }`

// Omit a key instead of setting it to undefined (exactOptionalPropertyTypes).
function withField<K extends keyof RescueDetails>(
  value: RescueDetails,
  key: K,
  next: RescueDetails[K] | undefined,
): RescueDetails {
  const { [key]: _removed, ...rest } = value
  return next === undefined ? rest : { ...rest, [key]: next }
}

/**
 * "Who needs help, and where?" Shown only once someone is trapped or injured.
 * Every answer is optional: a frightened reporter can skip all of it. These
 * are the details a rescue team plans around (boat or wading, how many, who
 * cannot walk out), the ones most often missing from rescue requests.
 */
export function RescueDetailsFields({
  value,
  onChange,
  locationHintKey = 'rescue.locationHint',
}: Props) {
  const { t } = useLanguage()
  const count = value.peopleNeedingHelp
  const groups = value.vulnerableGroups ?? []

  const setCount = (next: number | undefined) => {
    const valid =
      next !== undefined && Number.isInteger(next) && next >= 1
        ? Math.min(next, MAX_PEOPLE_NEEDING_HELP)
        : undefined
    onChange(withField(value, 'peopleNeedingHelp', valid))
  }

  const toggleGroup = (group: VulnerableGroup) => {
    const next = groups.includes(group) ? groups.filter((g) => g !== group) : [...groups, group]
    onChange(withField(value, 'vulnerableGroups', next.length > 0 ? next : undefined))
  }

  const togglePosition = (position: PeoplePosition) => {
    onChange(
      withField(value, 'peoplePosition', value.peoplePosition === position ? undefined : position),
    )
  }

  // Tapping the selected answer again takes it back to "not answered": an
  // unsure reporter must not send a guess as fact to the dispatcher.
  const toggleOnScene = (onScene: boolean) => {
    onChange(
      withField(value, 'reporterOnScene', value.reporterOnScene === onScene ? undefined : onScene),
    )
  }

  return (
    <fieldset className="space-y-3 rounded-xl border-2 border-danger-500/30 bg-danger-500/5 p-3">
      <legend className="px-1 text-sm font-bold text-surface-800">
        {t('rescue.who')}
        <span className="ml-1 font-normal text-surface-500">{t('common.optionalSkip')}</span>
      </legend>

      <div>
        <label
          htmlFor="people-needing-help"
          className="mb-2 block text-sm font-semibold text-surface-700"
        >
          {t('rescue.count')}
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={t('rescue.fewer')}
            onClick={() => {
              setCount(count === undefined ? undefined : count - 1)
            }}
            className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-surface-200 bg-white text-surface-700"
          >
            <Minus className="h-4 w-4" aria-hidden={true} />
          </button>
          <input
            id="people-needing-help"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_PEOPLE_NEEDING_HELP}
            placeholder={t('rescue.notSure')}
            value={count ?? ''}
            onChange={(e) => {
              setCount(e.target.value === '' ? undefined : Number(e.target.value))
            }}
            className="h-11 w-24 rounded-xl border-2 border-surface-200 bg-surface-50 text-center text-base text-surface-900 focus:border-brand-500 focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            aria-label={t('rescue.more')}
            onClick={() => {
              setCount((count ?? 0) + 1)
            }}
            className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-surface-200 bg-white text-surface-700"
          >
            <Plus className="h-4 w-4" aria-hidden={true} />
          </button>
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold text-surface-700">{t('rescue.vulnerable')}</p>
        <div className="flex flex-wrap gap-2">
          {vulnerableGroupSchema.options.map((group) => (
            <button
              key={group}
              type="button"
              aria-pressed={groups.includes(group)}
              onClick={() => {
                toggleGroup(group)
              }}
              className={chip(groups.includes(group))}
            >
              {t(`rescue.vulnerable.${group}`)}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold text-surface-700">{t('rescue.position')}</p>
        <div className="flex flex-wrap gap-2">
          {peoplePositionSchema.options.map((position) => (
            <button
              key={position}
              type="button"
              aria-pressed={value.peoplePosition === position}
              onClick={() => {
                togglePosition(position)
              }}
              className={chip(value.peoplePosition === position)}
            >
              {t(`rescue.position.${position}`)}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold text-surface-700">{t('rescue.withThem')}</p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={value.reporterOnScene === true}
            onClick={() => {
              toggleOnScene(true)
            }}
            className={chip(value.reporterOnScene === true)}
          >
            {t('rescue.yesWithThem')}
          </button>
          <button
            type="button"
            aria-pressed={value.reporterOnScene === false}
            onClick={() => {
              toggleOnScene(false)
            }}
            className={chip(value.reporterOnScene === false)}
          >
            {t('rescue.notWithThem')}
          </button>
        </div>
        {value.reporterOnScene === false && (
          <p className="mt-2 text-xs font-medium text-surface-600">{t(locationHintKey)}</p>
        )}
      </div>
    </fieldset>
  )
}
