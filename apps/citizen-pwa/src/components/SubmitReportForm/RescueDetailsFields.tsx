import { Minus, Plus } from 'lucide-react'
import {
  MAX_PEOPLE_NEEDING_HELP,
  peoplePositionSchema,
  vulnerableGroupSchema,
  type VulnerableGroup,
} from '@bantayog/shared-validators'
import type { RescueDetails } from '../../services/rescue-details.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { Choice } from './ReportHeader.js'

const LABEL_CLASS = 'm-0 text-base font-bold text-surface-900'
const ROUND_BUTTON =
  'flex h-12 w-12 items-center justify-center rounded-2xl border-0 bg-white text-surface-900 active:bg-surface-200'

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
 * What a rescue team plans around: how many, who cannot walk out, where in the
 * building. Every answer is optional and can be taken back: a frightened
 * reporter can skip all of it, and must never send a guess as fact.
 */
export function RescueDetailsFields({
  value,
  onChange,
}: {
  value: RescueDetails
  onChange: (value: RescueDetails) => void
}) {
  const { t } = useLanguage()
  const count = value.peopleNeedingHelp
  const groups = value.vulnerableGroups ?? []

  function setCount(next: number | undefined): void {
    const valid =
      next !== undefined && Number.isInteger(next) && next >= 1
        ? Math.min(next, MAX_PEOPLE_NEEDING_HELP)
        : undefined
    onChange(withField(value, 'peopleNeedingHelp', valid))
  }

  function toggleGroup(group: VulnerableGroup): void {
    const next = groups.includes(group) ? groups.filter((g) => g !== group) : [...groups, group]
    onChange(withField(value, 'vulnerableGroups', next.length > 0 ? next : undefined))
  }

  return (
    <div className="grid grid-cols-1 gap-5">
      <div>
        <label htmlFor="people-needing-help" className={`block ${LABEL_CLASS}`}>
          {t('rescue.count')}
        </label>
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            aria-label={t('rescue.fewer')}
            onClick={() => {
              setCount(count === undefined ? undefined : count - 1)
            }}
            className={ROUND_BUTTON}
          >
            <Minus size={22} strokeWidth={3} aria-hidden="true" />
          </button>
          <input
            id="people-needing-help"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_PEOPLE_NEEDING_HELP}
            placeholder={t('rescue.notSure')}
            value={count ?? ''}
            onChange={(event) => {
              setCount(event.target.value === '' ? undefined : Number(event.target.value))
            }}
            className="h-12 w-28 rounded-2xl border-0 bg-white text-center text-lg font-bold text-surface-900 placeholder:text-base placeholder:font-medium placeholder:text-surface-700"
          />
          <button
            type="button"
            aria-label={t('rescue.more')}
            onClick={() => {
              setCount((count ?? 0) + 1)
            }}
            className={ROUND_BUTTON}
          >
            <Plus size={22} strokeWidth={3} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div>
        <p className={LABEL_CLASS}>{t('rescue.vulnerable')}</p>
        <div className="mt-2 flex flex-wrap gap-2 [&_[aria-pressed=false]]:bg-white">
          {vulnerableGroupSchema.options.map((group) => (
            <Choice
              key={group}
              isChosen={groups.includes(group)}
              onClick={() => {
                toggleGroup(group)
              }}
            >
              {t(`rescue.vulnerable.${group}`)}
            </Choice>
          ))}
        </div>
      </div>

      <div>
        <p className={LABEL_CLASS}>{t('rescue.position')}</p>
        <div className="mt-2 flex flex-wrap gap-2 [&_[aria-pressed=false]]:bg-white">
          {peoplePositionSchema.options.map((position) => (
            <Choice
              key={position}
              isChosen={value.peoplePosition === position}
              onClick={() => {
                onChange(
                  withField(
                    value,
                    'peoplePosition',
                    value.peoplePosition === position ? undefined : position,
                  ),
                )
              }}
            >
              {t(`rescue.position.${position}`)}
            </Choice>
          ))}
        </div>
      </div>
      <p className="m-0 text-sm leading-snug text-surface-700">{t('rescue.optional')}</p>
    </div>
  )
}
