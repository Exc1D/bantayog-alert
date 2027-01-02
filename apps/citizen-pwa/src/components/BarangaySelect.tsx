import { useHomeBarangay, setHomeBarangay } from '../hooks/useHomeBarangay.js'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { FIELD_CLASS } from './field-class.js'
import { barangaysOf } from './SubmitReportForm/location-constants.js'

/**
 * Asked once, and always there to change: people are not always at home. Nothing before
 * the town is known.
 */
export function BarangaySelect({
  className = '',
  onChoose,
}: {
  className?: string
  onChoose?: () => void
}) {
  const { t } = useLanguage()
  const townId = useHomeTown()
  const barangay = useHomeBarangay()
  if (!townId) return null
  return (
    <>
      <label className={`block text-base font-bold leading-snug text-surface-900 ${className}`}>
        {t(barangay ? 'home.barangay.yours' : 'home.barangay.ask')}
        <select
          value={barangay ?? ''}
          onChange={(event) => {
            setHomeBarangay(event.target.value)
            onChoose?.()
          }}
          className={FIELD_CLASS}
        >
          <option value="">{t('home.barangay.choose')}</option>
          {barangaysOf(townId).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {/* The box cuts a long name at very large text, and two can begin the same. */}
      {barangay ? (
        <p
          aria-hidden="true"
          className="m-0 mt-1 hidden text-base font-bold leading-snug large:block"
        >
          {barangay}
        </p>
      ) : null}
    </>
  )
}
