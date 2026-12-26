import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

export function ConsentCheck({
  textKey,
  isChecked,
  onChange,
}: {
  textKey: MessageKey
  isChecked: boolean
  onChange: (isChecked: boolean) => void
}) {
  const { t } = useLanguage()
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-3xl bg-surface-100 p-4 text-[15px] font-medium leading-snug text-surface-900">
      <input
        type="checkbox"
        checked={isChecked}
        onChange={(event) => {
          onChange(event.currentTarget.checked)
        }}
        className="m-0 h-7 w-7 shrink-0 accent-brand-600"
      />
      {t(textKey)}
    </label>
  )
}

/** The phone could not save the report, so nothing was sent. */
export function SaveError() {
  const { t } = useLanguage()
  return (
    <p role="alert" className="m-0 mb-3 text-base font-bold leading-snug text-danger-600">
      {t('report.saveFailed')}
    </p>
  )
}
