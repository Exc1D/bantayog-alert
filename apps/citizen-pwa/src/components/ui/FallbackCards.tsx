import { Phone, MessageSquare } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'

interface FallbackCardsProps {
  hotlineNumber: string
  emphasized?: boolean
  onCallClick?: () => void
  onSmsClick?: () => void
}

export function FallbackCards({
  hotlineNumber,
  emphasized = false,
  onCallClick,
  onSmsClick,
}: FallbackCardsProps) {
  const { t } = useLanguage()
  return (
    <div className="fallback-grid">
      <button
        type="button"
        onClick={onCallClick}
        aria-label={t('fallback.callAria')}
        className={`fallback-card${emphasized ? ' fallback-card--emphasized' : ''}`}
      >
        <div className="fallback-icon" aria-hidden="true">
          <Phone size={16} />
        </div>
        <div className="fallback-action">{t('fallback.call')}</div>
        <div className="fallback-detail">{hotlineNumber}</div>
      </button>
      <button
        type="button"
        onClick={onSmsClick}
        aria-label={t('fallback.smsAria', { number: hotlineNumber })}
        className={`fallback-card${emphasized ? ' fallback-card--emphasized' : ''}`}
      >
        <div className="fallback-icon" aria-hidden="true">
          <MessageSquare size={16} />
        </div>
        <div className="fallback-action">{t('fallback.sms')}</div>
        <div className="fallback-detail">{hotlineNumber}</div>
      </button>
    </div>
  )
}
