import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Phone } from 'lucide-react'
import {
  signInWithPhoneNumber,
  RecaptchaVerifier,
  PhoneAuthProvider,
  signInWithCredential,
} from 'firebase/auth'
import { useToast } from '../hooks/useToast.js'
import { Toast } from '../components/Toast.js'
import { auth, hasFirebaseConfig } from '../services/firebase.js'
import { getStoredPhone, setStoredPhone } from '../services/phone-session-storage.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { authErrorKey } from '../utils/auth-error-key.js'

export function LoginPage() {
  const navigate = useNavigate()
  const { show, message, type, toast } = useToast()
  const { language, t } = useLanguage()
  const [step, setStep] = useState<'phone' | 'otp'>('phone')
  // Seed from sessionStorage so users who bounce between /login and /register
  // (e.g. wrong-account → register flow) keep the phone they already typed.
  const [phone, setPhone] = useState(() => getStoredPhone())
  const [otp, setOtp] = useState('')
  const [loading, setLoading] = useState(false)
  const [verificationId, setVerificationId] = useState<string | null>(null)
  const recaptchaContainerRef = useRef<HTMLDivElement>(null)
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // The invisible reCAPTCHA. A failed send clears it, so the next attempt
  // builds a fresh one here instead of leaving the citizen stuck until reload.
  function ensureRecaptchaVerifier(): RecaptchaVerifier | null {
    if (recaptchaVerifierRef.current) return recaptchaVerifierRef.current
    if (!hasFirebaseConfig() || !recaptchaContainerRef.current) return null
    try {
      recaptchaVerifierRef.current = new RecaptchaVerifier(auth(), 'recaptcha-verifier', {
        size: 'invisible',
      })
    } catch (error) {
      console.error('Failed to initialize RecaptchaVerifier:', error)
    }
    return recaptchaVerifierRef.current
  }

  useEffect(() => {
    ensureRecaptchaVerifier()

    return () => {
      recaptchaVerifierRef.current?.clear()
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  const PH_MOBILE_REGEX = /^\+63[89]\d{9}$/

  const handlePhoneSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()

    const normalizedPhone = phone.replace(/\s/g, '')
    if (!PH_MOBILE_REGEX.test(normalizedPhone)) {
      toast(t('login.invalidPhone'), 'error')
      return
    }

    if (!hasFirebaseConfig()) {
      toast(t('auth.unavailable'), 'error')
      return
    }

    const verifier = ensureRecaptchaVerifier()
    if (!verifier) {
      toast(t('auth.recaptchaFailed'), 'error')
      return
    }

    setLoading(true)
    try {
      const confirmationResult = await signInWithPhoneNumber(auth(), normalizedPhone, verifier)
      setVerificationId(confirmationResult.verificationId)
      setStep('otp')
    } catch (error) {
      console.error('SMS send error:', error)
      toast(t(authErrorKey(error, 'authError.unexpected')), 'error')
      verifier.clear()
      recaptchaVerifierRef.current = null
    } finally {
      setLoading(false)
    }
  }

  const handleOtpSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (!verificationId || otp.length !== 6) {
      toast(t('login.needCode'), 'error')
      return
    }

    setLoading(true)
    try {
      const credential = PhoneAuthProvider.credential(verificationId, otp)
      await signInWithCredential(auth(), credential)
      toast(t('login.success'), 'success')
      timeoutRef.current = setTimeout(() => void navigate('/profile'), 500)
    } catch (error) {
      console.error('OTP verification error:', error)
      toast(t(authErrorKey(error, 'authError.unexpected')), 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-surface-100">
      {/* Back header */}
      <div className="flex items-center gap-3 px-4 py-4 border-b bg-white border-surface-200">
        <button
          type="button"
          onClick={() => void navigate(-1)}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-none bg-transparent cursor-pointer"
          aria-label={t('common.back')}
        >
          <ArrowLeft size={20} className="text-surface-900" />
        </button>
        <h1 className="m-0 font-semibold text-lg text-surface-900">{t('login.title')}</h1>
      </div>

      <div className="p-6 max-w-md mx-auto">
        {step === 'phone' ? (
          <>
            <div className="mb-6">
              <p className="text-sm text-surface-600">{t('login.intro')}</p>
            </div>
            <form
              id="login-phone-form"
              name="login-phone-form"
              onSubmit={(e) => void handlePhoneSubmit(e)}
            >
              <label htmlFor="login-phone" className="sr-only">
                {t('auth.phoneLabel')}
              </label>
              <div className="relative mb-4">
                <Phone
                  size={20}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400"
                  aria-hidden="true"
                />
                <input
                  id="login-phone"
                  name="phone"
                  autoComplete="tel"
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    const next = e.target.value
                    setPhone(next)
                    setStoredPhone(next)
                  }}
                  placeholder="+63 XXX XXX XXXX"
                  className="w-full pl-10 pr-4 py-3 border border-surface-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none"
                  disabled={loading}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-brand-600 text-white font-medium rounded-lg hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
              >
                {t(loading ? 'common.sending' : 'common.continue')}
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="mb-6">
              <p className="text-sm text-surface-600 mb-2">{t('login.otpIntro')}</p>
              <p className="text-xs text-surface-500">{phone}</p>
            </div>
            <form
              id="login-otp-form"
              name="login-otp-form"
              onSubmit={(e) => void handleOtpSubmit(e)}
            >
              <label htmlFor="login-otp" className="sr-only">
                {t('auth.otpLabel')}
              </label>
              <input
                id="login-otp"
                name="otp"
                autoComplete="one-time-code"
                type="text"
                inputMode="numeric"
                value={otp}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6)
                  setOtp(digits)
                }}
                placeholder="000000"
                className="w-full px-4 py-3 text-center text-2xl tracking-widest border border-surface-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none mb-4"
                disabled={loading}
                maxLength={6}
              />
              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="w-full py-3 bg-brand-600 text-white font-medium rounded-lg hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
              >
                {t(loading ? 'login.verifying' : 'login.title')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('phone')
                  setOtp('')
                }}
                className="w-full py-3 mt-2 text-sm font-medium text-surface-600 hover:text-surface-900 bg-transparent border-none cursor-pointer"
              >
                {t('login.changePhone')}
              </button>
            </form>
          </>
        )}

        {/* Invisible reCAPTCHA container */}
        <div id="recaptcha-verifier" ref={recaptchaContainerRef} className="sr-only" />
      </div>

      <Toast show={show} message={message} type={type} />
    </main>
  )
}
