import type { MessageKey } from '../../utils/translations.js'

type Translate = (key: MessageKey, vars?: Readonly<Record<string, string | number>>) => string

export type SheetState = 'success' | 'queued' | 'failed_retryable' | 'failed_terminal'

export interface RevealVariant {
  headline: string
  subline: string
  sublineTl: string | undefined
  bannerVariant: 'success' | 'queued' | 'failed' | 'danger'
  receiverText: string | undefined
  primaryButton: string
  primaryVariant: 'primary' | 'amber' | 'red'
  secondaryButton: string | undefined
  permissionText: string
}

// English sheets keep a Filipino subtitle; a Filipino sheet already is that
// text, so the subtitle is dropped instead of shown twice.
export function buildVariants(
  office: string,
  t: Translate,
  isEnglish: boolean,
): Record<SheetState, RevealVariant> {
  const vars = { office }
  return {
    success: {
      headline: t('reveal.success.headline'),
      subline: t('reveal.success.subline', vars),
      sublineTl: isEnglish ? 'Narinig namin kayo. Hawak na ng MDRRMO ang inyong ulat.' : undefined,
      bannerVariant: 'success',
      receiverText: t('reveal.success.receiver', vars),
      primaryButton: t('reveal.success.primary'),
      primaryVariant: 'primary',
      secondaryButton: undefined,
      permissionText: t('reveal.success.footer'),
    },
    queued: {
      headline: t('reveal.queued.headline'),
      subline: t('reveal.queued.subline', vars),
      sublineTl: undefined,
      bannerVariant: 'queued',
      receiverText: t('reveal.queued.receiver'),
      primaryButton: t('reveal.queued.primary'),
      primaryVariant: 'amber',
      secondaryButton: t('reveal.keepDraft'),
      permissionText: t('reveal.queued.footer'),
    },
    failed_retryable: {
      headline: t('reveal.retry.headline'),
      subline: t('reveal.retry.subline'),
      sublineTl: isEnglish
        ? 'Ligtas ang inyong ulat. Nagre-retry kami. Kung emergency, tawagan kami ngayon.'
        : undefined,
      bannerVariant: 'failed',
      receiverText: undefined,
      primaryButton: t('reveal.retry.primary'),
      primaryVariant: 'red',
      secondaryButton: t('reveal.keepDraft'),
      permissionText: t('reveal.retry.footer'),
    },
    failed_terminal: {
      headline: t('reveal.terminal.headline'),
      subline: t('reveal.terminal.subline', vars),
      sublineTl: isEnglish
        ? 'Hindi naipasa ang ulat. Kung emergency, tumawag agad sa hotline o magpadala ng SMS.'
        : undefined,
      bannerVariant: 'danger',
      receiverText: undefined,
      primaryButton: t('reveal.terminal.primary'),
      primaryVariant: 'amber',
      secondaryButton: t('reveal.keepDraft'),
      permissionText: t('reveal.terminal.footer'),
    },
  }
}
