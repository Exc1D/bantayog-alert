import type { SubmissionState } from '../../hooks/useSubmissionMachine.js'
import { MAX_RETRIES } from '../../hooks/useSubmissionMachine.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

const BANNER_CONFIG: Partial<
  Record<SubmissionState, { message: MessageKey; bg: string; fg: string }>
> = {
  submitting: {
    message: 'common.sending',
    bg: 'var(--color-surface)',
    fg: '#25292A',
  },
  server_confirmed: {
    message: 'banner.received',
    bg: 'var(--color-success-bg)',
    fg: 'var(--color-success-fg)',
  },
  queued: {
    message: 'banner.queued',
    bg: 'var(--color-queued-bg)',
    fg: 'var(--color-queued-fg)',
  },
  failed_retryable: {
    message: 'banner.retrying',
    bg: 'var(--color-queued-bg)',
    fg: 'var(--color-queued-fg)',
  },
  failed_terminal: {
    message: 'banner.failed',
    bg: 'var(--color-failed-bg)',
    fg: 'var(--color-failed-fg)',
  },
}

interface OfflineBannerProps {
  state: SubmissionState
  retryCount: number
}

export function OfflineBanner({ state, retryCount }: OfflineBannerProps) {
  const { t } = useLanguage()
  const config = BANNER_CONFIG[state]
  if (!config) {
    return null
  }

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        padding: 'var(--spacing-md) var(--spacing-lg)',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: config.bg,
        color: config.fg,
        fontWeight: 600,
        marginBottom: 'var(--spacing-md)',
      }}
    >
      {t(config.message)}
      {state === 'failed_retryable' && retryCount > 0 && (
        <span style={{ marginLeft: 'var(--spacing-sm)', opacity: 0.8 }}>
          {t('banner.attempt', { count: retryCount, max: MAX_RETRIES })}
        </span>
      )}
      {state === 'submitting' && (
        <span aria-hidden="true" style={{ marginLeft: 'var(--spacing-sm)' }}>
          &bull;&bull;&bull;
        </span>
      )}
    </div>
  )
}
