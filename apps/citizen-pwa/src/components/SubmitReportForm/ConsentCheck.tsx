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
    <label
      id="ask-consent"
      className="flex cursor-pointer items-start gap-3 rounded-3xl bg-surface-100 p-4 text-[0.9375rem] font-medium leading-snug text-surface-900"
    >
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
