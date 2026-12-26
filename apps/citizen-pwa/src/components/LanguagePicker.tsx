import { useLanguage } from '../hooks/useLanguage.js'
import type { Language } from '../utils/translations.js'

const LANGUAGE_OPTIONS: readonly { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'fil', label: 'Filipino' },
]

/** English / Filipino choice. Each option is written in its own language. */
export function LanguagePicker() {
  const { language, setLanguage, t } = useLanguage()
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="sr-only">{t('language.heading')}</legend>
      <div className="flex gap-1 rounded-full bg-white p-1 ring-1 ring-surface-200 large:flex-col large:rounded-[32px]">
        {LANGUAGE_OPTIONS.map((option) => (
          <label
            key={option.value}
            className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-full px-4 text-base font-bold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600 ${
              language === option.value ? 'bg-surface-900 text-white' : 'text-surface-900'
            }`}
          >
            <input
              type="radio"
              name="language"
              value={option.value}
              checked={language === option.value}
              onChange={() => {
                setLanguage(option.value)
              }}
              className="sr-only"
            />
            <span lang={option.value}>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
