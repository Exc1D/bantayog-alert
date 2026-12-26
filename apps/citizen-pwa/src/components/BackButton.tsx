import { ArrowLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useLanguage } from '../hooks/useLanguage.js'

/** Back to where the person was, or Home when this screen was opened first. */
export function BackButton() {
  const navigate = useNavigate()
  const { t } = useLanguage()
  return (
    <button
      type="button"
      aria-label={t('common.back')}
      onClick={() => {
        if (window.history.length > 1) void navigate(-1)
        else void navigate('/')
      }}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-white text-surface-900"
    >
      <ArrowLeft size={22} aria-hidden="true" />
    </button>
  )
}
