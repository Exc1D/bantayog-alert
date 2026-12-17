import { useLanguage } from '../hooks/useLanguage.js'
import type { Language } from '../utils/translations.js'

const LANGUAGE_OPTIONS: readonly { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'fil', label: 'Filipino' },
]

/**
 * English / Filipino choice. The heading is in both languages and each option
 * is written in its own language, so either reader can find it.
 */
export function LanguagePicker() {
  const { language, setLanguage, t } = useLanguage()
  return (
    <fieldset className="m-0 p-0 border-0">
      <legend className="text-xs font-semibold uppercase tracking-wider px-4 pt-6 pb-2 text-surface-600">
        {t('language.heading')}
      </legend>
      <div className="bg-white px-4 py-3 flex gap-2">
        {LANGUAGE_OPTIONS.map((option) => (
          <label
            key={option.value}
            className={`flex-1 min-h-11 flex items-center justify-center rounded-xl border-2 text-sm font-semibold cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 ${
              language === option.value
                ? 'border-brand-600 bg-brand-50 text-brand-600'
                : 'border-surface-200 text-[#25292a]'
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
