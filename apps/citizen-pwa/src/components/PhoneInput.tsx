import { useLanguage } from '../hooks/useLanguage.js'
import { setStoredPhone } from '../services/phone-session-storage.js'
import type { MessageKey } from '../utils/translations.js'
import { ErrorNote } from './ErrorNote.js'
import { FIELD_CLASS } from './field-class.js'

/** The number to sign in with, and right under it what went wrong with it. */
export function PhoneInput({
  label,
  value,
  onChange,
  problem,
  isDisabled,
}: {
  label: string
  value: string
  onChange: (phone: string) => void
  problem: MessageKey | null
  isDisabled: boolean
}) {
  const { t } = useLanguage()
  // A failed text message is not the number's fault.
  const isWrong = problem === 'login.invalidPhone'
  return (
    <>
      <p className="m-0 mb-4 text-base leading-snug text-surface-900">{t('auth.phoneNote')}</p>
      <label className="block text-base font-bold text-surface-900">
        {label}
        <input
          name="phone"
          type="tel"
          autoComplete="tel"
          value={value}
          onChange={(event) => {
            onChange(event.target.value)
            // Kept for people who go between signing in and creating an account.
            setStoredPhone(event.target.value)
          }}
          maxLength={20}
          placeholder="0917 123 4567"
          aria-invalid={isWrong}
          className={`${FIELD_CLASS} ${isWrong ? '!border-danger-600' : ''}`}
          disabled={isDisabled}
        />
      </label>
      <Problem of={problem} />
    </>
  )
}

export function Problem({ of: problem }: { of: MessageKey | null }) {
  if (!problem) return null
  return (
    <div className="mt-3">
      <ErrorNote message={problem} />
    </div>
  )
}
