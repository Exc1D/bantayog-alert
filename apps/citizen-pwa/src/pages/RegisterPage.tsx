import { useState, useEffect, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { linkWithPhoneNumber, RecaptchaVerifier, updateProfile } from 'firebase/auth'
import type { Auth, User } from 'firebase/auth'
import { auth } from '../services/firebase.js'
import { registerCitizen } from '../services/callables.js'
import { useToast } from '../hooks/useToast.js'
import { Toast } from '../components/Toast.js'
import { getStoredPhone, setStoredPhone } from '../services/phone-session-storage.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { authErrorKey } from '../utils/auth-error-key.js'

type Step = 'phone' | 'otp' | 'name' | 'consent'

const STEPS: Step[] = ['phone', 'otp', 'name', 'consent']

export function RegisterPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { show, message, type, toast } = useToast()
  const { language, t } = useLanguage()
  const isResume = searchParams.get('resume') === 'registration'

  const [step, setStep] = useState<Step>(isResume ? 'consent' : 'phone')
  // Seed from sessionStorage so users who bounce here from /login (or back)
  // do not have to retype the +63 prefix. The resume effect below still
  // overrides this with `currentUser.phoneNumber` when applicable.
  const [phone, setPhone] = useState(() => {
    if (isResume) return '+63'
    return getStoredPhone()
  })
  const [otp, setOtp] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [consentGiven, setConsentGiven] = useState(false)
  const [loading, setLoading] = useState(false)
  const [confirmationResult, setConfirmationResult] = useState<{
    confirm: (code: string) => Promise<unknown>
  } | null>(null)
  const [verifier, setVerifier] = useState<RecaptchaVerifier | null>(null)

  useEffect(() => {
    return () => {
      verifier?.clear()
    }
  }, [verifier])

  // Pre-populate the displayName if the user already has one (e.g. they
  // completed `updateProfile` but not `registerCitizen` last time).
  useEffect(() => {
    if (!isResume) return
    let u
    try {
      u = auth().currentUser
    } catch {
      return
    }
    if (!u) return
    if (u.displayName) setDisplayName(u.displayName) // eslint-disable-line react-hooks/set-state-in-effect
    if (u.phoneNumber) setPhone(u.phoneNumber)
  }, [isResume])

  // Registration links a phone to the anonymous account the citizen already
  // has; without one there is nothing to link, so say why and stop.
  const signedInUser = useCallback((): { firebaseAuth: Auth; currentUser: User } | null => {
    let firebaseAuth
    try {
      firebaseAuth = auth()
    } catch {
      toast(t('auth.unavailable'), 'error')
      return null
    }
    const currentUser = firebaseAuth.currentUser
    if (!currentUser) {
      toast(t('register.notSignedIn'), 'error')
      return null
    }
    return { firebaseAuth, currentUser }
  }, [toast, t])

  const handleSendOtp = useCallback(async () => {
    const signedIn = signedInUser()
    if (!signedIn) return
    const { firebaseAuth, currentUser } = signedIn
    setLoading(true)
    try {
      const recaptchaVerifier = new RecaptchaVerifier(firebaseAuth, 'recaptcha-container', {
        size: 'invisible',
      })
      setVerifier(recaptchaVerifier)
      const result = await linkWithPhoneNumber(currentUser, phone, recaptchaVerifier)
      setConfirmationResult({ confirm: (code: string) => result.confirm(code) })
      setStep('otp')
    } catch (e: unknown) {
      console.error('[register] sending the verification code failed:', e)
      toast(t(authErrorKey(e, 'register.sendFailed')), 'error')
    } finally {
      setLoading(false)
    }
  }, [phone, signedInUser, toast, t])

  const handleVerifyOtp = useCallback(async () => {
    if (!confirmationResult) return
    setLoading(true)
    try {
      await confirmationResult.confirm(otp)
      setStep('name')
    } catch (e: unknown) {
      console.error('[register] verifying the code failed:', e)
      toast(t(authErrorKey(e, 'authError.invalidCode')), 'error')
    } finally {
      setLoading(false)
    }
  }, [confirmationResult, otp, toast, t])

  const handleSaveName = useCallback(async () => {
    const signedIn = signedInUser()
    if (!signedIn) return
    const { currentUser } = signedIn
    setLoading(true)
    try {
      await updateProfile(currentUser, { displayName })
      setStep('consent')
    } catch (e: unknown) {
      console.error('[register] saving the name failed:', e)
      toast(t(authErrorKey(e, 'register.saveNameFailed')), 'error')
    } finally {
      setLoading(false)
    }
  }, [displayName, signedInUser, toast, t])

  const handleConsent = useCallback(async () => {
    if (!consentGiven) return
    setLoading(true)
    try {
      await registerCitizen()
      sessionStorage.removeItem('bantayog_reg_phone')
      toast(t('register.welcome'), 'success')
      void navigate('/', { replace: true })
    } catch (e: unknown) {
      console.error('[register] registerCitizen failed:', e)
      toast(t(authErrorKey(e, 'register.failed')), 'error')
    } finally {
      setLoading(false)
    }
  }, [consentGiven, navigate, toast, t])

  return (
    <main
      id="main-content"
      lang={language}
      className="min-h-[100dvh] bg-white flex flex-col relative"
    >
      <button
        type="button"
        onClick={() => {
          void navigate(-1)
        }}
        className="absolute top-4 left-4 flex min-h-11 min-w-11 items-center justify-center rounded-full"
        aria-label={t('common.back')}
      >
        <ArrowLeft size={20} className="text-surface-900" />
      </button>

      <h1 className="text-center text-2xl font-bold text-surface-900 pt-14 pb-2">
        {t('register.title')}
      </h1>

      <div id="recaptcha-container" />

      <div className="flex flex-col flex-1 px-4 pt-16 pb-8">
        {/* Step indicator dots */}
        <div className="flex items-center justify-center gap-2 mb-6">
          {STEPS.map((s) => (
            <div
              key={s}
              className={
                step === s
                  ? 'w-6 h-2 bg-brand-500 rounded-full'
                  : 'w-2 h-2 bg-surface-200 rounded-full'
              }
            />
          ))}
        </div>

        {step === 'phone' && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void handleSendOtp()
            }}
          >
            <label
              htmlFor="register-phone"
              className="mb-4 text-sm font-semibold text-surface-900 block"
            >
              {t('register.phonePrompt')}
            </label>
            <input
              id="register-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => {
                const raw = e.target.value
                // Strip non-digits except the leading +, trim whitespace,
                // enforce a sensible max length to avoid junk in storage.
                const normalized = raw
                  .trim()
                  .replace(/[^+\d]/g, '')
                  .slice(0, 16)
                setPhone(normalized)
                if (normalized.length <= 16) {
                  setStoredPhone(normalized)
                }
              }}
              placeholder="+63XXXXXXXXXX"
              className="w-full h-14 rounded-xl border border-surface-200 px-4 text-base focus:border-brand-500 focus:outline-none mb-4"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full h-14 rounded-xl text-white font-semibold text-base disabled:opacity-70 bg-brand-600 hover:bg-brand-700 transition-colors"
            >
              {t(loading ? 'register.sending' : 'register.sendCode')}
            </button>
          </form>
        )}

        {step === 'otp' && (
          <div>
            <p
              id="register-otp-prompt"
              className="mb-4 text-[0.9375rem] font-semibold text-surface-900"
            >
              {t('register.otpPrompt', { phone })}
            </p>
            <input
              type="text"
              aria-labelledby="register-otp-prompt"
              autoComplete="one-time-code"
              inputMode="numeric"
              value={otp}
              onChange={(e) => {
                setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
              }}
              maxLength={6}
              className="w-full text-center font-mono text-2xl tracking-[0.5em] h-14 rounded-xl border border-surface-200 focus:border-brand-500 focus:outline-none mb-4"
            />
            <button
              type="button"
              onClick={() => {
                void handleVerifyOtp()
              }}
              disabled={loading || otp.length < 6}
              className="w-full h-14 rounded-xl text-white font-semibold text-base disabled:opacity-70 bg-brand-600 hover:bg-brand-700 transition-colors"
            >
              {t(loading ? 'register.verifying' : 'register.verify')}
            </button>
          </div>
        )}

        {step === 'name' && (
          <div>
            <p
              id="register-name-prompt"
              className="mb-4 text-[0.9375rem] font-semibold text-surface-900"
            >
              {t('register.namePrompt')}
            </p>
            <input
              type="text"
              aria-labelledby="register-name-prompt"
              autoComplete="name"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value)
              }}
              placeholder={t('register.namePlaceholder')}
              className="w-full h-14 rounded-xl border border-surface-200 px-4 text-base focus:border-brand-500 focus:outline-none mb-4"
            />
            <button
              type="button"
              onClick={() => {
                void handleSaveName()
              }}
              disabled={loading || !displayName.trim()}
              className="w-full h-14 rounded-xl text-white font-semibold text-base disabled:opacity-70 bg-brand-600 hover:bg-brand-700 transition-colors"
            >
              {t(loading ? 'register.saving' : 'register.saveName')}
            </button>
          </div>
        )}

        {step === 'consent' && (
          <div>
            <p className="mb-4 text-[0.9375rem] font-semibold text-surface-900">
              {t('register.linked')}
            </p>
            {language === 'en' ? (
              <p lang="fil" className="mb-1 text-xs text-surface-500 italic">
                Nakakonekta na ang iyong mga naunang ulat sa account na ito.
              </p>
            ) : null}
            <div className="my-4 p-3 rounded-xl bg-surface-100">
              <p className="mb-2 text-xs font-semibold text-surface-900">
                {t('register.privacyTitle')}
              </p>
              <p className="text-xs text-surface-600 leading-relaxed">
                {t('register.privacyBody')}
              </p>
              {language === 'en' ? (
                <p lang="fil" className="mt-1 text-xs text-surface-500 italic">
                  Ang iyong datos ay pinoproseso ayon sa RA 10173. Kinokolekta lamang ang kailangan
                  para sa iyong mga ulat.
                </p>
              ) : null}
            </div>
            <label className="flex gap-2 items-start mb-4 cursor-pointer">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => {
                  setConsentGiven(e.target.checked)
                }}
                className="mt-0.5"
              />
              <span className="text-xs text-surface-900">{t('register.consent')}</span>
            </label>
            <button
              type="button"
              onClick={() => {
                void handleConsent()
              }}
              disabled={!consentGiven}
              className="w-full h-14 rounded-xl text-white font-semibold text-base disabled:opacity-70 bg-brand-600 hover:bg-brand-700 transition-colors"
            >
              {t('register.create')}
            </button>
          </div>
        )}
      </div>

      <Toast show={show} message={message} type={type} />
    </main>
  )
}
