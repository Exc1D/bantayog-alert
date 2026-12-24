import type { CSSProperties } from 'react'

export type PushPermissionBannerPermission =
  | Extract<NotificationPermission, 'default' | 'denied'>
  | 'registration_failed'

interface PushPermissionBannerProps {
  permission: PushPermissionBannerPermission
  onDismiss: () => void
  onRetry: () => void | Promise<void>
  isRetrying?: boolean
}

const BANNER_TEXT: Record<
  PushPermissionBannerPermission,
  { title: string; message: string; retry?: { label: string; busyLabel: string } }
> = {
  denied: {
    title: 'Dispatch push notifications are blocked',
    message:
      'Your browser is blocking dispatch notifications. Open browser settings for this site and allow notifications so urgent dispatches can reach you.',
  },
  default: {
    title: 'Dispatch push notifications are not enabled',
    message:
      'Enable notifications on this device so urgent dispatches can reach you while the app is backgrounded.',
    retry: { label: 'Enable notifications', busyLabel: 'Enabling...' },
  },
  registration_failed: {
    title: 'This phone cannot receive dispatch alerts',
    message:
      'Keep this app open to see new dispatches, and tell your admin. Check that notifications are allowed for this app, then try again.',
    retry: { label: 'Try again', busyLabel: 'Trying again...' },
  },
}

const styles = {
  banner: {
    position: 'sticky',
    top: 0,
    zIndex: 30,
    width: '100%',
    borderBottom: '1px solid rgba(167, 52, 0, 0.45)',
    background: '#1f1712',
    color: 'var(--text-primary)',
    padding: '0.875rem 1rem',
  },
  content: {
    maxWidth: '52rem',
    margin: '0 auto',
    display: 'flex',
    gap: '0.75rem',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
  },
  copy: {
    minWidth: '16rem',
    flex: '1 1 18rem',
  },
  title: {
    margin: 0,
    fontSize: '0.95rem',
    fontWeight: 700,
  },
  message: {
    margin: '0.25rem 0 0',
    color: 'var(--text-secondary)',
    fontSize: '0.875rem',
    lineHeight: 1.45,
  },
  actions: {
    display: 'flex',
    gap: '0.5rem',
    flexWrap: 'wrap',
  },
  button: {
    minHeight: 'var(--touch-target-min)',
    borderRadius: '0.5rem',
    border: '1px solid rgba(241, 245, 249, 0.18)',
    padding: '0.625rem 0.875rem',
    color: 'var(--text-primary)',
    background: 'rgba(241, 245, 249, 0.08)',
    cursor: 'pointer',
  },
  primaryButton: {
    background: 'var(--amber-accent)',
    borderColor: 'var(--amber-accent)',
  },
  disabledButton: {
    opacity: 0.6,
    cursor: 'not-allowed',
  },
} satisfies Record<string, CSSProperties>

export function PushPermissionBanner({
  permission,
  onDismiss,
  onRetry,
  isRetrying = false,
}: PushPermissionBannerProps) {
  const { title, message, retry } = BANNER_TEXT[permission]

  return (
    <section role="alert" aria-atomic="true" style={styles.banner}>
      <div style={styles.content}>
        <div style={styles.copy}>
          <p style={styles.title}>{title}</p>
          <p style={styles.message}>{message}</p>
        </div>
        <div style={styles.actions}>
          {retry ? (
            <button
              type="button"
              onClick={() => {
                void onRetry()
              }}
              disabled={isRetrying}
              aria-busy={isRetrying || undefined}
              style={{
                ...styles.button,
                ...styles.primaryButton,
                ...(isRetrying ? styles.disabledButton : {}),
              }}
            >
              {isRetrying ? retry.busyLabel : retry.label}
            </button>
          ) : null}
          <button type="button" onClick={onDismiss} style={styles.button}>
            Dismiss
          </button>
        </div>
      </div>
    </section>
  )
}
