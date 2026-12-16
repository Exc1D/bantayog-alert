import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'

// fallow-ignore-file security-sink
import { BellRing, Check, ShieldCheck, Save } from 'lucide-react'
import { onAuthStateChanged } from 'firebase/auth'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { useSlotMachine } from '../../hooks/useSlotMachine.js'
import { useMunicipalityContact } from '../../hooks/useMunicipalityContact.js'
import { useFcmToken } from '../../hooks/useFcmToken.js'
import { auth, hasFirebaseConfig } from '../../services/firebase.js'
import { StatusBanner } from '../ui/StatusBanner'
import { Button } from '../ui/Button'
import { FallbackCards } from '../ui/FallbackCards'
import { Timeline } from '../ui/Timeline'
import { buildVariants } from './buildVariants'
import { RevealHeader } from './RevealHeader'
import { SecretCodeBlock } from './SecretCodeBlock'
import { GuardianCTA } from './GuardianCTA'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

type TimelineEventState = 'complete' | 'pending' | 'queued' | 'failed'

// Message keys, not text: the sheet translates them as it renders.
const TIMELINE_STEPS: Record<
  RevealSheetProps['state'],
  { label: MessageKey; meta: MessageKey | 'now'; state: TimelineEventState }[]
> = {
  success: [
    { label: 'reveal.tl.received', meta: 'now', state: 'complete' },
    { label: 'reveal.tl.firstReview', meta: 'reveal.tl.within15', state: 'pending' },
    { label: 'reveal.tl.dispatched', meta: 'reveal.tl.weText', state: 'pending' },
  ],
  queued: [
    { label: 'reveal.tl.savedPhone', meta: 'now', state: 'queued' },
    { label: 'reveal.tl.sendOnline', meta: 'reveal.tl.automatic', state: 'pending' },
    { label: 'reveal.tl.receivedMdrrmo', meta: 'reveal.tl.textRef', state: 'pending' },
  ],
  failed_retryable: [
    { label: 'reveal.tl.drafted', meta: 'now', state: 'complete' },
    { label: 'reveal.tl.attemptFailed', meta: 'reveal.tl.networkError', state: 'failed' },
    { label: 'reveal.tl.retrySend', meta: 'reveal.tl.retryOrCall', state: 'pending' },
  ],
  failed_terminal: [
    { label: 'reveal.tl.drafted', meta: 'now', state: 'complete' },
    { label: 'reveal.tl.stopped', meta: 'reveal.tl.multipleFailed', state: 'failed' },
    { label: 'reveal.tl.callHotline', meta: 'reveal.tl.fasterThanApp', state: 'pending' },
  ],
}

function useAuthGuest() {
  // null = loading (firebase present), true = guest (no account), false = registered
  const [isGuest, setIsGuest] = useState<boolean | null>(() => (hasFirebaseConfig() ? null : true))

  useEffect(() => {
    if (!hasFirebaseConfig()) return
    return onAuthStateChanged(auth(), (u) => {
      setIsGuest(u === null || u.isAnonymous)
    })
  }, [])

  return isGuest
}

function useVibrate(state: string) {
  useEffect(() => {
    if (!('vibrate' in navigator)) return
    try {
      if (state === 'success') navigator.vibrate([15, 80, 25])
      else if (state === 'queued') navigator.vibrate([30])
      else navigator.vibrate([30, 60, 30])
    } catch {
      // vibrate not available
    }
  }, [state])
}

function useSecretVisibility(
  typewriterComplete: boolean,
  secretCode: string | undefined,
  reducedMotion: boolean,
) {
  const [secretVisible, setSecretVisible] = useState(false)

  useEffect(() => {
    if (!typewriterComplete || !secretCode) return
    const t = setTimeout(
      () => {
        setSecretVisible(true)
      },
      reducedMotion ? 0 : 300,
    )
    return () => {
      clearTimeout(t)
    }
  }, [typewriterComplete, secretCode, reducedMotion])

  return secretVisible
}

function getNotificationPermission(): NotificationPermission {
  if (typeof Notification === 'undefined') return 'denied'
  return Notification.permission
}

function NotificationPrompt({
  isGuest,
  state,
  successComplete,
}: {
  isGuest: boolean | null
  state: RevealSheetProps['state']
  successComplete: boolean
}) {
  if (state !== 'success' || isGuest === null || !successComplete) return null
  return <NotificationPromptInner isGuest={isGuest} />
}

function NotificationPromptInner({ isGuest }: { isGuest: boolean }) {
  const [dismissed, setDismissed] = useState(false)
  const [requesting, setRequesting] = useState(false)
  const [hasError, setHasError] = useState(false)
  const { requestPermission } = useFcmToken()

  const handleAccept = useCallback(async () => {
    setRequesting(true)
    setHasError(false)
    try {
      const ok = await requestPermission()
      if (ok) {
        setDismissed(true)
      } else {
        // Permission denied, no token, or setup failure
        setHasError(true)
      }
    } catch {
      setHasError(true)
    } finally {
      setRequesting(false)
    }
  }, [requestPermission])

  const handleDismiss = useCallback(() => {
    setDismissed(true)
  }, [])

  const wrappedAccept = useCallback((): void => {
    void handleAccept()
  }, [handleAccept])

  // If dismissed, don't show
  if (dismissed) return null

  // For guests, always show GuardianCTA regardless of permission state
  if (isGuest) {
    return <GuardianCTA />
  }

  // For registered users, check permission but allow error UI after failures
  // Only hide if permission was explicitly granted and setup succeeded (dismissed)
  // or if user explicitly denied (permission === 'denied' and not hasError)
  // If permission is 'granted' but hasError, show error/retry UI
  // If permission is 'default', show the prompt
  const permission = getNotificationPermission()
  if (permission === 'denied' && !hasError) return null

  return (
    <NotificationOffer
      isRequesting={requesting}
      hasError={hasError}
      onAccept={wrappedAccept}
      onDismiss={handleDismiss}
    />
  )
}

function NotificationOffer({
  isRequesting,
  hasError,
  onAccept,
  onDismiss,
}: {
  isRequesting: boolean
  hasError: boolean
  onAccept: () => void
  onDismiss: () => void
}) {
  const { t } = useLanguage()
  const handleClick = useCallback((): void => {
    onAccept()
  }, [onAccept])

  return (
    <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50 p-4">
      <div className="flex gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-600">
          <BellRing size={18} />
        </div>
        <div>
          <p className="m-0 text-sm font-bold text-surface-900">{t('notify.title')}</p>
          <p className="m-0 mt-1 text-xs leading-relaxed text-surface-600">{t('notify.body')}</p>
          {hasError && (
            <p className="m-0 mt-1 text-xs leading-relaxed text-rose-600">{t('notify.error')}</p>
          )}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="primary" fullWidth onClick={handleClick} disabled={isRequesting}>
          {isRequesting ? t('notify.asking') : hasError ? t('notify.tryAgain') : t('notify.accept')}
        </Button>
        <Button variant="secondary" fullWidth onClick={onDismiss}>
          {t('notify.notNow')}
        </Button>
      </div>
    </div>
  )
}

export interface RevealSheetProps {
  state: 'success' | 'queued' | 'failed_retryable' | 'failed_terminal'
  referenceCode: string
  secretCode?: string
  municipalityId?: string
  onClose?: () => void
  onPrimaryAction?: () => void
  /** Pre-filled SMS fallback text; defaults to just the reference code. */
  smsBody?: string
}

// fallow-ignore-next-line complexity
export function RevealSheet({
  state,
  referenceCode,
  secretCode,
  municipalityId,
  onClose,
  onPrimaryAction,
  smsBody,
}: RevealSheetProps) {
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const reducedMotion = useReducedMotion()
  const contact = useMunicipalityContact(municipalityId)
  const isEnglish = language === 'en'
  const variants = useMemo(
    () => buildVariants(contact.label, t, isEnglish),
    [contact.label, t, isEnglish],
  )
  const { display: slotDisplay, done: slotDone } = useSlotMachine(
    referenceCode,
    reducedMotion ? 0 : 600,
    reducedMotion ? 0 : 400,
  )
  const displayedCode = reducedMotion ? referenceCode : slotDisplay
  const typewriterComplete = reducedMotion ? true : slotDone
  const isGuest = useAuthGuest()
  const secretVisible = useSecretVisibility(typewriterComplete, secretCode, reducedMotion)

  useVibrate(state)

  const variant = variants[state]

  const guardianIcon = useMemo(() => {
    if (state === 'success') return <Check size={16} />
    if (state === 'queued') return <Save size={16} />
    return <ShieldCheck size={16} />
  }, [state])

  const afterglowTime = new Date().toLocaleTimeString('en-PH', {
    hour: '2-digit',
    minute: '2-digit',
  })

  const timelineEvents = TIMELINE_STEPS[state].map((step) => ({
    label: t(step.label),
    meta: step.meta === 'now' ? afterglowTime : t(step.meta),
    state: step.state,
  }))

  const handleTrackReport = useCallback(() => {
    void navigate(`/track/${encodeURIComponent(referenceCode)}`)
  }, [navigate, referenceCode])

  const handleCallHotline = useCallback(() => {
    const telDigits = contact.hotline.replace(/[^\d+]/g, '')
    if (!telDigits || !/\d/.test(telDigits)) {
      console.warn('[RevealSheet] Invalid hotline number:', contact.hotline)
      return
    }
    window.location.href = `tel:${telDigits}`
  }, [contact.hotline])

  const handleSmsFallback = useCallback(() => {
    const normalizedHotline = contact.hotline.replace(/[^\d+]/g, '')
    if (!normalizedHotline || !/\d/.test(normalizedHotline)) {
      console.warn('[RevealSheet] Invalid hotline number:', contact.hotline)
      return
    }
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    const sep = isIOS ? '&' : '?'
    window.location.href = `sms:${normalizedHotline}${sep}body=${encodeURIComponent(smsBody ?? `BANTAYOG ${referenceCode}\n[Add incident details]`)}`
  }, [contact.hotline, referenceCode, smsBody])

  const handlePrimaryAction = useCallback(() => {
    if (onPrimaryAction) {
      onPrimaryAction()
      return
    }
    if (state === 'success') {
      handleTrackReport()
    } else if (state === 'failed_terminal') {
      handleCallHotline()
    } else {
      onClose?.()
    }
  }, [onPrimaryAction, state, handleTrackReport, handleCallHotline, onClose])

  return (
    <div lang={language} className="fixed inset-0 z-50 pointer-events-none">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-surface-900/60 pointer-events-auto"
        role="button"
        aria-label={t('reveal.close')}
        tabIndex={0}
        onClick={onClose}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onClose?.()
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose?.()
          }
        }}
      />

      {/* Sheet */}
      <div
        className="absolute bottom-0 left-0 right-0 max-h-[90svh] overflow-y-auto bg-surface-50 rounded-t-3xl p-5 pointer-events-auto shadow-2xl"
        style={{
          animation: 'reveal-slide-up 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards',
        }}
      >
        <div className="w-10 h-1 bg-surface-400 rounded-full mx-auto mt-3 mb-4" />

        <RevealHeader state={state} reducedMotion={reducedMotion} />

        <StatusBanner variant={variant.bannerVariant} icon={guardianIcon}>
          {variant.headline}
        </StatusBanner>

        <p className="reveal-subheadline">
          {variant.subline}
          {variant.sublineTl ? (
            <span className="tl-hint" style={{ display: 'block', marginTop: '0.25rem' }}>
              {variant.sublineTl}
            </span>
          ) : null}
        </p>

        {/* Reference Code */}
        <div
          className={`reveal-ref-box${state === 'queued' ? ' reveal-ref-box--queued' : state === 'failed_retryable' ? ' reveal-ref-box--failed' : ''}`}
        >
          <div className="reveal-ref-label">
            {state === 'queued' ? t('reveal.draftRef') : t('reveal.ref')}
          </div>
          <div className="reveal-ref-code">{displayedCode}</div>
          <div className="reveal-ref-note">
            {state === 'success'
              ? t('reveal.submittedAt', { time: new Date().toLocaleTimeString() })
              : state === 'queued'
                ? t('reveal.finalOnSend')
                : t('reveal.nothingLost')}
          </div>
        </div>

        {variant.receiverText ? (
          <div className="reveal-receiver">
            <div
              className={`reveal-receiver-dot reveal-receiver-dot--${state === 'queued' ? 'queued' : 'success'}`}
            />
            <span className="reveal-receiver-text">{variant.receiverText}</span>
          </div>
        ) : null}

        <Timeline events={timelineEvents} />

        {state === 'success' && typewriterComplete && (
          <div className="text-center text-xs text-surface-600 mt-2">
            {t('reveal.sentAt', { time: afterglowTime, office: contact.label })}
          </div>
        )}

        {secretCode && state === 'success' && typewriterComplete && (
          <SecretCodeBlock
            secretCode={secretCode}
            reducedMotion={reducedMotion}
            secretVisible={secretVisible}
          />
        )}

        <NotificationPrompt isGuest={isGuest} state={state} successComplete={typewriterComplete} />

        <FallbackCards
          hotlineNumber={contact.hotline}
          emphasized={state !== 'success' ? state === 'failed_retryable' : false}
          onCallClick={handleCallHotline}
          onSmsClick={handleSmsFallback}
        />

        <Button
          variant={variant.primaryVariant}
          fullWidth
          onClick={handlePrimaryAction}
          className="mt-4"
        >
          {variant.primaryButton}
        </Button>

        {variant.secondaryButton ? (
          <div className="reveal-secondary-btn">
            <Button variant="secondary" fullWidth onClick={onClose}>
              {variant.secondaryButton}
            </Button>
          </div>
        ) : null}

        <p className="reveal-footer">{variant.permissionText}</p>
      </div>
    </div>
  )
}
