import { useNavigate } from 'react-router-dom'
import { CheckCircle, LogIn } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

const GUARDIAN_BENEFITS: MessageKey[] = [
  'guardian.benefitPrefs',
  'guardian.benefitDevices',
  'guardian.benefitStatus',
]

export function GuardianCTA() {
  const navigate = useNavigate()
  const { t } = useLanguage()

  return (
    <div className="mt-4 mb-2 rounded-xl overflow-hidden bg-gradient-to-br from-brand-500 to-brand-600 p-4">
      <p className="text-white font-bold text-base mb-1">{t('guardian.title')}</p>
      <p className="text-brand-100 text-xs mb-3">{t('guardian.body')}</p>
      <ul className="space-y-1 mb-3">
        {GUARDIAN_BENEFITS.map((benefit) => (
          <li key={benefit} className="flex items-center gap-2 text-white text-xs">
            <CheckCircle size={12} className="text-brand-200 shrink-0" />
            {t(benefit)}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          void navigate('/register')
        }}
        className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg bg-white text-brand-600 font-semibold text-sm border-none cursor-pointer active:bg-brand-50 transition-colors"
      >
        <LogIn size={14} />
        {t('guardian.cta')}
      </button>
    </div>
  )
}
