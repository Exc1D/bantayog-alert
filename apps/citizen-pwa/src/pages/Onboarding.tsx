import { useState, useCallback } from 'react'
import { motion, AnimatePresence, useMotionValue } from 'framer-motion'
import { AlertTriangle, Send, ShieldCheck, ArrowRight, Download } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useInstallPrompt } from '../hooks/useInstallPrompt.js'
import { useUIStore } from '../lib/store.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { LanguagePicker } from '../components/LanguagePicker.js'
import type { MessageKey } from '../utils/translations.js'

const EASE_SMOOTH: [number, number, number, number] = [0.4, 0, 0.2, 1]
const EASE_ANTICIPATE: [number, number, number, number] = [0.34, 1.56, 0.64, 1]

/* ── Step 0: Welcome ── */
function StepWelcome() {
  const { t } = useLanguage()
  return (
    <div className="flex flex-col items-center px-6 pt-8 pb-4">
      <motion.div
        className="w-full max-w-[280px] h-[200px] flex items-center justify-center"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, ease: EASE_ANTICIPATE }}
      >
        <img
          src="/watchtower.svg"
          alt={t('onboarding.illustration')}
          className="w-full h-full object-contain"
        />
      </motion.div>

      {/* One step shows at a time, so each step's title is the page's h1. */}
      <motion.h1
        className="text-[28px] font-bold text-surface-900 text-center mt-8"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1, ease: EASE_SMOOTH }}
      >
        {t('onboarding.welcome')}
      </motion.h1>
      <motion.p
        className="text-[18px] font-semibold text-surface-500 text-center mt-2"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.15, ease: EASE_SMOOTH }}
      >
        {t('onboarding.tagline')}
      </motion.p>
      <motion.p
        className="text-base text-surface-700 text-center mt-6 max-w-[320px]"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.2, ease: EASE_SMOOTH }}
      >
        {t('onboarding.intro')}
      </motion.p>
      <motion.div
        className="mt-8 px-4 py-2 rounded-full bg-brand-100"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.25, ease: EASE_SMOOTH }}
      >
        {/* The motto: Filipino in every language. */}
        <span lang="fil" className="text-xs font-medium text-brand-600">
          Bayanihan sa Panahon ng Sakuna
        </span>
      </motion.div>
      {/* The first screen a new citizen sees, so the language choice is here
          rather than only in Settings. */}
      <div className="w-full max-w-[320px] mt-2">
        <LanguagePicker />
      </div>
    </div>
  )
}

/* ── Step 1: How It Works ── */
const HOW_STEPS: {
  Icon: typeof AlertTriangle
  titleKey: MessageKey
  bodyKey: MessageKey
}[] = [
  {
    Icon: AlertTriangle,
    titleKey: 'onboarding.how.reportTitle',
    bodyKey: 'onboarding.how.reportBody',
  },
  { Icon: Send, titleKey: 'onboarding.how.sendTitle', bodyKey: 'onboarding.how.sendBody' },
  {
    Icon: ShieldCheck,
    titleKey: 'onboarding.how.helpTitle',
    bodyKey: 'onboarding.how.helpBody',
  },
]

function StepHowItWorks() {
  const { t } = useLanguage()
  return (
    <div className="flex flex-col px-6 pt-8 pb-4">
      <motion.h1
        className="text-[28px] font-bold text-surface-900 text-center"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_SMOOTH }}
      >
        {t('onboarding.howTitle')}
      </motion.h1>

      <div className="mt-10 relative">
        {HOW_STEPS.map(({ Icon, titleKey, bodyKey }, i) => (
          <motion.div
            key={titleKey}
            className="flex items-start gap-4 mb-8"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.4, delay: i * 0.15, ease: EASE_SMOOTH }}
          >
            <motion.div
              className="w-14 h-14 rounded-full bg-gradient-to-br from-brand-500 to-brand-600 flex items-center justify-center flex-shrink-0 shadow-md"
              initial={{ scale: 0.5 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.4, delay: i * 0.15 + 0.1, ease: EASE_ANTICIPATE }}
            >
              <Icon size={22} className="text-white" />
            </motion.div>
            <div className="pt-1">
              <h3 className="text-base font-semibold text-surface-900">{t(titleKey)}</h3>
              <p className="text-xs text-surface-500 mt-1 leading-relaxed">{t(bodyKey)}</p>
            </div>
          </motion.div>
        ))}
      </div>

      <InstallPromptPanel />
    </div>
  )
}

function InstallPromptPanel() {
  const { canInstall, dismissInstallPrompt, platform, promptInstall } = useInstallPrompt({
    surface: 'onboarding',
  })
  const { t } = useLanguage()

  if (!canInstall) return null

  const isIos = platform === 'ios'

  return (
    <motion.div
      className="rounded-2xl border border-brand-500/20 bg-white p-4 shadow-sm"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: EASE_SMOOTH }}
    >
      <div className="flex items-start gap-3">
        <div className="h-10 w-10 rounded-full bg-brand-500/10 text-brand-600 flex items-center justify-center flex-shrink-0">
          <Download size={18} />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-surface-900">
            {t(isIos ? 'onboarding.install.iosTitle' : 'onboarding.install.title')}
          </h3>
          <p className="text-xs text-surface-600 mt-1 leading-relaxed">
            {t(isIos ? 'onboarding.install.iosBody' : 'onboarding.install.body')}
          </p>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-2">
        {!isIos && (
          <button
            type="button"
            onClick={() => void promptInstall()}
            className="h-10 px-4 rounded-lg bg-brand-500 text-white text-sm font-semibold flex items-center justify-center gap-2"
            aria-label={t('onboarding.install.aria')}
          >
            <Download size={16} />
            {t('onboarding.install.cta')}
          </button>
        )}
        <button
          type="button"
          onClick={dismissInstallPrompt}
          className="h-10 px-3 rounded-lg text-sm font-semibold text-surface-600"
        >
          {t(isIos ? 'onboarding.install.gotIt' : 'onboarding.install.notNow')}
        </button>
      </div>
    </motion.div>
  )
}

/* ── Main ── */
// Step 0 leads on; the last step finishes onboarding.
function NextButton({ step, onClick }: { step: number; onClick: () => void }) {
  const { t } = useLanguage()
  const isLast = step === 1
  return (
    <motion.button
      type="button"
      onClick={onClick}
      className={`w-full rounded-xl font-semibold text-base text-white flex items-center justify-center gap-2 bg-gradient-to-br from-brand-500 to-brand-600 active:scale-[0.98] transition-transform ${isLast ? 'h-16' : 'h-14'}`}
      whileTap={{ scale: 0.98 }}
    >
      {t(isLast ? 'onboarding.startReporting' : 'onboarding.getStarted')}
      {isLast && <ArrowRight size={20} />}
    </motion.button>
  )
}

export function Onboarding() {
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const setHasCompletedOnboarding = useUIStore((s) => s.setHasCompletedOnboarding)
  const [step, setStep] = useState(0)
  const [direction, setDirection] = useState(1)
  const dragX = useMotionValue(0)

  const goNext = useCallback(() => {
    if (step < 1) {
      setDirection(1)
      setStep((s) => s + 1)
    } else {
      setHasCompletedOnboarding(true)
      void navigate('/', { replace: true })
    }
  }, [step, setHasCompletedOnboarding, navigate])

  const goPrev = useCallback(() => {
    if (step > 0) {
      setDirection(-1)
      setStep((s) => s - 1)
    }
  }, [step])

  const skip = useCallback(() => {
    setHasCompletedOnboarding(true)
    void navigate('/', { replace: true })
  }, [setHasCompletedOnboarding, navigate])

  const handleDragEnd = useCallback(
    (_: unknown, info: { offset: { x: number } }) => {
      if (info.offset.x < -50 && step < 1) goNext()
      else if (info.offset.x > 50 && step > 0) goPrev()
    },
    [step, goNext, goPrev],
  )

  const variants = {
    enter: (dir: number) => ({ x: dir > 0 ? '100%' : '-100%', opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (dir: number) => ({ x: dir > 0 ? '-100%' : '100%', opacity: 0 }),
  }

  return (
    <main
      lang={language}
      className="min-h-[100dvh] bg-surface-100 flex flex-col relative overflow-hidden"
    >
      {/* Skip (step 0 only) */}
      {step === 0 && (
        <div className="absolute top-4 right-4 z-10">
          <button
            type="button"
            onClick={skip}
            className="min-h-11 px-3 text-sm font-medium text-brand-600 rounded-lg"
          >
            {t('onboarding.skip')}
          </button>
        </div>
      )}

      {/* Swipeable content */}
      <div className="flex-1 flex flex-col relative overflow-hidden">
        <motion.div
          className="flex-1 flex flex-col"
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.2}
          onDragEnd={handleDragEnd}
          style={{ x: dragX }}
        >
          <AnimatePresence custom={direction} mode="wait">
            <motion.div
              key={step}
              custom={direction}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.3, ease: EASE_SMOOTH }}
              className="flex-1 flex flex-col"
            >
              {step === 0 && <StepWelcome />}
              {step === 1 && <StepHowItWorks />}
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </div>

      {/* Bottom: dots + button */}
      <div
        className="px-6 pb-8 pt-4 bg-gradient-to-t from-surface-100 via-surface-100 to-transparent relative z-10"
        style={{ paddingBottom: 'max(32px, env(safe-area-inset-bottom, 0px))' }}
      >
        {/* Pagination dots */}
        <div className="flex items-center justify-center gap-2 mb-6">
          {[0, 1].map((i) => (
            <motion.div
              key={i}
              className="rounded-full"
              style={{ backgroundColor: i === step ? '#0F9488' : '#D5DEDD' }}
              animate={{ width: i === step ? 24 : 8, height: 8 }}
              transition={{ duration: 0.2 }}
            />
          ))}
        </div>

        <NextButton step={step} onClick={goNext} />
      </div>
    </main>
  )
}
