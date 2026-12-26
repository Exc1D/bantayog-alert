import type { ReactNode } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  House,
  Map,
  MessagesSquare,
  Megaphone,
  User,
  WifiOff,
  FileText,
  X,
  Siren,
} from 'lucide-react'
import { useOfflineQueueCount } from '../hooks/useOfflineQueueCount.js'
import { ReportStatusPill } from './ReportStatusPill.js'
import { useAlertReadState } from '../hooks/useAlertReadState.js'
import { useAlerts } from '../hooks/useAlerts.js'
import { useMyActiveReports } from '../hooks/useMyActiveReports.js'
import { useUIStore } from '../lib/store.js'
import { useReducedMotion } from '../hooks/useReducedMotion.js'
import { wizardSnapshot } from '../services/wizard-snapshot.js'
import { isCurrentAlert } from './HomeTab/town-status.js'
import { HomeDataProvider } from './HomeTab/HomeDataContext.js'
import { useLanguage } from '../hooks/useLanguage.js'
import type { MessageKey } from '../utils/translations.js'
import '../styles/design-tokens.css'

const TAB_PATHS = ['/', '/map', '/report', '/feed', '/profile'] as const
type TabPath = (typeof TAB_PATHS)[number]

const TABS: readonly {
  labelKey: MessageKey
  path: TabPath
  Icon: typeof House
  isCenter: boolean
}[] = [
  { labelKey: 'shell.tab.home', path: '/', Icon: House, isCenter: false },
  { labelKey: 'shell.tab.map', path: '/map', Icon: Map, isCenter: false },
  { labelKey: 'shell.tab.report', path: '/report', Icon: Megaphone, isCenter: true },
  { labelKey: 'shell.tab.feed', path: '/feed', Icon: MessagesSquare, isCenter: false },
  { labelKey: 'shell.tab.profile', path: '/profile', Icon: User, isCenter: false },
]

const PAGE_VARIANTS = {
  initial: (dir: 'forward' | 'backward') => ({ x: dir === 'forward' ? '10%' : '-10%', opacity: 0 }),
  animate: { x: 0, opacity: 1 },
  exit: (dir: 'forward' | 'backward') => ({ x: dir === 'forward' ? '-10%' : '10%', opacity: 0 }),
}

function bannerMotionProps(prefersReducedMotion: boolean) {
  if (prefersReducedMotion) {
    return {
      initial: false as const,
      animate: { y: 0, opacity: 1 },
      exit: { y: 0, opacity: 0 },
      transition: { duration: 0 },
    }
  }
  return {
    initial: { y: -40, opacity: 0 },
    animate: { y: 0, opacity: 1 },
    exit: { y: -40, opacity: 0 },
    transition: { duration: 0.3 },
  }
}

// The gesture lives on the <button> and the icon follows through variants.
// framer-motion makes any element with whileTap/whileHover focusable, so a
// gesture on the icon wrapper would add an empty Tab stop inside the FAB.
const REPORT_ICON_VARIANTS = {
  hover: { rotate: -8, scale: 1.05 },
  tap: { scale: 0.92 },
}

function reportFabGestureProps(prefersReducedMotion: boolean) {
  if (prefersReducedMotion) return {}
  return { whileHover: 'hover', whileTap: 'tap' }
}

export function CitizenShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { language, t } = useLanguage()
  const { isOnline, queueCount } = useOfflineQueueCount()
  const { alerts, loading: alertsLoading, error: alertsError } = useAlerts()
  const { reports, loading: reportsLoading, error: reportsError } = useMyActiveReports()
  const { isUnread, markAsRead, unreadCount } = useAlertReadState()
  const navDirection = useUIStore((s) => s.navDirection)
  const setNavDirection = useUIStore((s) => s.setNavDirection)
  const showOfflineBanner = !isOnline
  const prefersReducedMotion = useReducedMotion()
  const bannerMotion = bannerMotionProps(prefersReducedMotion)
  const [hasDraft, setHasDraft] = useState(false)
  const [isConfirmingDiscard, setIsConfirmingDiscard] = useState(false)
  const [openedAt] = useState(() => Date.now())
  const modalAlertRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  // Check for an in-progress wizard snapshot on mount. Hide the banner when
  // the user is already on the /report route (they're actively filling it).
  useEffect(() => {
    if (pathname.startsWith('/report')) return
    void wizardSnapshot
      .load()
      .then((snap) => {
        // Only picking a type is not a draft worth nagging about: Home does
        // that in one tap.
        const hasProgress = snap && (snap.step > 1 || snap.step1?.description.trim())
        setHasDraft(Boolean(hasProgress))
      })
      .catch((err: unknown) => {
        console.warn('[CitizenShell] Failed to load wizard snapshot:', err)
        // Non-fatal — draft resume is convenience, not required
      })
  }, [pathname])

  const newestAlert = useMemo(
    () => [...alerts].sort((a, b) => b.publishedAt - a.publishedAt)[0] ?? null,
    [alerts],
  )
  const alertIds = useMemo(() => alerts.map((alert) => alert.id), [alerts])
  const unreadAlertCount = unreadCount(alertIds)
  const homeData = useMemo(
    () => ({
      alerts,
      alertsLoading,
      alertsError,
      reports,
      reportsLoading,
      reportsError,
      unreadAlertCount,
    }),
    [alerts, alertsLoading, alertsError, reports, reportsLoading, reportsError, unreadAlertCount],
  )
  // Never over Home, which leads with the alert itself, nor over someone in
  // the middle of a report. Elsewhere once per alert: without the read check,
  // the same old alert covered the screen on every visit.
  const canInterrupt = pathname !== '/' && !pathname.startsWith('/report')
  const modalAlert =
    canInterrupt && newestAlert && isUnread(newestAlert.id) && isCurrentAlert(newestAlert, openedAt)
      ? newestAlert
      : null

  // Focus trap + Escape handling for foreground alert modal
  useEffect(() => {
    if (!modalAlert) return
    previousFocusRef.current = document.activeElement as HTMLElement | null
    // Focus the dialog container on open (screen readers will announce it)
    modalAlertRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        markAsRead(modalAlert.id)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = modalAlertRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      )
      if (!focusable || focusable.length === 0) return
      const first = focusable.item(0)
      const last = focusable.item(focusable.length - 1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      previousFocusRef.current?.focus()
    }
  }, [modalAlert, markAsRead])

  const handleNav = (path: string) => {
    const currentIndex = TAB_PATHS.indexOf(pathname as TabPath)
    const nextIndex = TAB_PATHS.indexOf(path as TabPath)
    setNavDirection(nextIndex >= currentIndex ? 'forward' : 'backward')
    void navigate(path)
  }

  const handleDiscardDraft = () => {
    void wizardSnapshot
      .clear()
      .then(() => {
        setHasDraft(false)
        setIsConfirmingDiscard(false)
      })
      .catch((err: unknown) => {
        console.warn('[CitizenShell] Failed to discard draft:', err)
        // Keep banner visible so user understands issue
      })
  }

  const handleResumeDraft = () => {
    setNavDirection('forward')
    setHasDraft(false)
    setIsConfirmingDiscard(false)
    void navigate('/report')
  }

  const showDraftBanner = hasDraft && !pathname.startsWith('/report')

  return (
    <>
      {/* Skip to main content link - visible on focus */}
      <a
        href="#main-content"
        lang={language}
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-4 focus-visible:left-4 focus-visible:z-[9999] focus-visible:px-4 focus-visible:py-2 focus-visible:rounded-lg focus-visible:font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-surface-900 focus-visible:ring-2 focus-visible:ring-white"
      >
        {t('shell.skipToMain')}
      </a>

      {/* h-[100dvh] flex-col gives every child a definite height so absolute
        descendants (MapTab, motion.div) can resolve inset-0 correctly.
        overflow-x-hidden clips the horizontal page-transition slide. */}
      <HomeDataProvider value={homeData}>
        <div className="h-[100dvh] flex flex-col overflow-x-hidden bg-surface-100">
          {modalAlert && (
            <div className="fixed inset-0 z-[10000] bg-surface-900/60">
              <div
                ref={modalAlertRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby="foreground-alert-title"
                lang={language}
                className="absolute left-1/2 top-1/2 w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-5 shadow-2xl"
              >
                <div className="mb-3 flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger-600/10 text-danger-600">
                    <Siren size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2
                      id="foreground-alert-title"
                      className="m-0 text-lg font-bold text-surface-900"
                    >
                      {modalAlert.title}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-surface-700">
                      {modalAlert.body}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={t('shell.alert.dismiss')}
                    className="rounded-full p-2 text-surface-500 active:bg-surface-100"
                    onClick={() => {
                      markAsRead(modalAlert.id)
                    }}
                  >
                    <X size={18} />
                  </button>
                </div>
                <button
                  type="button"
                  className="mt-2 h-11 w-full rounded-lg border-none bg-brand-600 text-sm font-bold text-white"
                  onClick={() => {
                    markAsRead(modalAlert.id)
                    handleNav('/alerts')
                  }}
                >
                  {t('shell.alert.view')}
                </button>
              </div>
            </div>
          )}

          {/* Offline banner — shrinks the flex-1 main area when visible */}
          <AnimatePresence>
            {showOfflineBanner && (
              <motion.div
                {...bannerMotion}
                className="shrink-0 z-toast bg-warning-400/10 border-b border-warning-400/30 px-4 py-2 flex items-center justify-center gap-2"
                role="status"
                aria-live="polite"
                aria-atomic="true"
                lang={language}
              >
                <WifiOff size={16} className="text-warning-500" />
                <span className="text-sm font-medium text-warning-500">
                  {queueCount > 0
                    ? t(queueCount === 1 ? 'shell.offline.queuedOne' : 'shell.offline.queuedMany', {
                        count: queueCount,
                      })
                    : t('shell.offline.saved')}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Draft resume banner — shows when an in-progress wizard snapshot exists
          and the user is not already on /report. */}
          <AnimatePresence>
            {showDraftBanner && (
              <motion.div
                {...bannerMotion}
                className="shrink-0 z-toast bg-brand-50 border-b border-brand-200 px-4 py-2 flex flex-wrap items-center gap-2"
                role="status"
                aria-label={t('shell.draft.label')}
                aria-live="polite"
                aria-atomic="true"
                lang={language}
              >
                <FileText size={16} className="text-brand-600 shrink-0" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-surface-900 m-0">
                    {t(
                      isConfirmingDiscard ? 'shell.draft.discardTitle' : 'shell.draft.resumeTitle',
                    )}
                  </p>
                  {isConfirmingDiscard ? (
                    <p className="text-xs text-surface-600 italic m-0">
                      {t('shell.draft.cannotUndo')}
                    </p>
                  ) : language === 'en' ? (
                    // The Filipino gloss for English readers; Filipino readers
                    // already have it in the line above.
                    <p lang="fil" className="text-xs text-surface-600 italic m-0">
                      Hindi pa natapos ang ulat
                    </p>
                  ) : null}
                </div>
                {isConfirmingDiscard ? (
                  <div className="basis-full flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsConfirmingDiscard(false)
                      }}
                      className="text-xs font-semibold text-brand-700 px-2 py-1.5 rounded-md min-h-11"
                    >
                      {t('shell.draft.keep')}
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscardDraft}
                      className="text-xs font-semibold text-white bg-danger-600 px-3 py-1.5 rounded-md min-h-11"
                    >
                      {t('shell.draft.discardReport')}
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleResumeDraft}
                      className="text-xs font-semibold text-white bg-brand-600 px-3 py-1.5 rounded-md min-h-11"
                    >
                      {t('shell.draft.resume')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsConfirmingDiscard(true)
                      }}
                      className="text-xs font-medium text-surface-600 px-2 py-1.5 rounded-md min-h-11"
                      aria-label={t('shell.draft.discardLabel')}
                    >
                      {t('shell.draft.discard')}
                    </button>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Page content — flex-1 min-h-0 gives a definite height; relative makes
          it the containing block for the absolute motion.div inside */}
          <main id="main-content" className="flex-1 relative min-h-0">
            <AnimatePresence mode="wait" custom={navDirection}>
              <motion.div
                key={pathname}
                custom={navDirection}
                {...(prefersReducedMotion
                  ? {}
                  : {
                      variants: PAGE_VARIANTS,
                      initial: 'initial' as const,
                      exit: 'exit' as const,
                    })}
                animate={prefersReducedMotion ? { opacity: 1 } : 'animate'}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : {
                        duration: 0.3,
                        ease: [0.4, 0, 0.2, 1] as [number, number, number, number],
                      }
                }
                className="absolute inset-0"
              >
                {children}
              </motion.div>
            </AnimatePresence>
          </main>

          <ReportStatusPill suppressResponderNotice={modalAlert !== null} />

          {/* Bottom nav — in flex flow so its height is subtracted from main.
          The FAB's -mt-6 intentionally overlaps into main; that's fine since
          main has no overflow:hidden. */}
          <nav
            aria-label={t('shell.nav')}
            lang={language}
            className="shrink-0 z-nav border-t border-surface-200 bg-white"
            style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
          >
            <div className="flex items-center justify-around h-16 max-w-lg mx-auto relative">
              {TABS.map(({ path, labelKey, Icon, isCenter }) => {
                const label = t(labelKey)
                const isActive = pathname === path

                if (isCenter) {
                  return (
                    <div key={path} className="relative h-16 w-16 flex items-center justify-center">
                      <motion.button
                        type="button"
                        aria-label={label}
                        onClick={() => {
                          handleNav(path)
                        }}
                        className="chunky absolute top-1 flex h-9 w-16 items-center justify-center rounded-2xl border-0 pb-0.5 before:absolute before:-bottom-6 before:-top-1 before:left-0 before:right-0 bg-danger-600 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-danger-600"
                        {...reportFabGestureProps(prefersReducedMotion)}
                      >
                        <motion.div
                          variants={REPORT_ICON_VARIANTS}
                          transition={{ type: 'spring', stiffness: 400, damping: 15 }}
                        >
                          <Icon size={24} strokeWidth={2.5} className="text-white" />
                        </motion.div>
                      </motion.button>
                      <span className="pointer-events-none absolute bottom-[9px] whitespace-nowrap text-[13px] font-bold leading-none text-danger-600">
                        {label}
                      </span>
                    </div>
                  )
                }

                return (
                  <button
                    key={path}
                    type="button"
                    onClick={() => {
                      handleNav(path)
                    }}
                    {...(isActive ? { 'aria-current': 'page' as const } : {})}
                    className="relative flex flex-col items-center justify-center w-16 h-16 gap-1 min-w-[44px] min-h-[44px] border-none bg-transparent cursor-pointer"
                  >
                    <motion.div
                      animate={isActive ? { scale: prefersReducedMotion ? 1 : 1.1 } : { scale: 1 }}
                      transition={{ duration: prefersReducedMotion ? 0 : 0.15 }}
                    >
                      <Icon
                        size={24}
                        strokeWidth={isActive ? 2.75 : 2}
                        className={isActive ? 'text-brand-600' : 'text-surface-600'}
                      />
                    </motion.div>
                    <span
                      className={`text-[13px] font-semibold leading-none ${isActive ? 'text-brand-600' : 'text-surface-600'}`}
                    >
                      {label}
                    </span>
                    {isActive && (
                      <motion.div
                        layoutId="navbar-indicator"
                        className="absolute top-0 h-1 w-9 rounded-b-full bg-brand-600"
                        transition={
                          prefersReducedMotion
                            ? { duration: 0 }
                            : { type: 'spring', stiffness: 500, damping: 30 }
                        }
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </nav>
        </div>
      </HomeDataProvider>
    </>
  )
}
