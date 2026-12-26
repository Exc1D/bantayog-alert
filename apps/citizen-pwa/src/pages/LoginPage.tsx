import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  signInWithPhoneNumber,
  RecaptchaVerifier,
  PhoneAuthProvider,
  signInWithCredential,
} from 'firebase/auth'
import { useToast } from '../hooks/useToast.js'
import { BackButton } from '../components/BackButton.js'
import { FIELD_CLASS } from '../components/field-class.js'
import { skyForHour } from '../components/HomeTab/TownScene.js'
import { SceneHeader } from '../components/SceneHeader.js'
import { auth, hasFirebaseConfig } from '../services/firebase.js'
import { getStoredPhone, setStoredPhone } from '../services/phone-session-storage.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { authErrorKey } from '../utils/auth-error-key.js'

export function LoginPage() {
  const navigate = useNavigate()
  const { toast } = useToast()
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
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-white">
      <div className="mx-auto max-w-lg pb-10">
        <SceneHeader
          title={t('login.title')}
          sky={skyForHour(new Date().getHours())}
          mood="happy"
          isCompact
          controls={<BackButton />}
        >
          <p className="mt-1">{t(step === 'phone' ? 'login.intro' : 'login.otpIntro')}</p>
        </SceneHeader>

        {step === 'phone' ? (
          <form
            id="login-phone-form"
            name="login-phone-form"
            className="px-4 pt-5"
            onSubmit={(e) => void handlePhoneSubmit(e)}
          >
            <label className="block text-base font-bold text-surface-900">
              {t('auth.phoneLabel')}
              <input
                name="phone"
                autoComplete="tel"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value)
                  setStoredPhone(e.target.value)
                }}
                placeholder="+63 XXX XXX XXXX"
                className={FIELD_CLASS}
                disabled={loading}
              />
            </label>
            <button type="submit" disabled={loading} className="btn btn--primary btn--full mt-4">
              {t(loading ? 'common.sending' : 'register.sendCode')}
            </button>
          </form>
        ) : (
          <form
            id="login-otp-form"
            name="login-otp-form"
            className="px-4 pt-5"
            onSubmit={(e) => void handleOtpSubmit(e)}
          >
            <label className="block text-base font-bold text-surface-900">
              {t('auth.otpLabel')}
              <span className="block text-[0.9375rem] font-normal">{phone}</span>
              <input
                name="otp"
                autoComplete="one-time-code"
                type="text"
                inputMode="numeric"
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                }}
                placeholder="000000"
                className={`${FIELD_CLASS} text-center text-2xl tracking-widest`}
                disabled={loading}
                maxLength={6}
              />
            </label>
            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="btn btn--primary btn--full mt-4"
            >
              {t(loading ? 'login.verifying' : 'login.title')}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('phone')
                setOtp('')
              }}
              className="mt-1 min-h-11 w-full border-0 bg-transparent text-[0.9375rem] font-bold text-brand-600"
            >
              {t('login.changePhone')}
            </button>
          </form>
        )}

        {/* Invisible reCAPTCHA container */}
        <div id="recaptcha-verifier" ref={recaptchaContainerRef} className="sr-only" />
      </div>
    </main>
  )
}
