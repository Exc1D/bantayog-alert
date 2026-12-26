import { useState, useEffect, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { linkWithPhoneNumber, RecaptchaVerifier, updateProfile } from 'firebase/auth'
import type { Auth, User } from 'firebase/auth'
import { auth } from '../services/firebase.js'
import { registerCitizen } from '../services/callables.js'
import { useToast } from '../hooks/useToast.js'
import { BackButton } from '../components/BackButton.js'
import { FIELD_CLASS } from '../components/field-class.js'
import { PhoneInput, Problem } from '../components/PhoneInput.js'
import { skyForHour } from '../components/HomeTab/TownScene.js'
import { SceneHeader } from '../components/SceneHeader.js'
import { getStoredPhone } from '../services/phone-session-storage.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { authErrorKey } from '../utils/auth-error-key.js'
import { toSignInPhone } from '../utils/sign-in-phone.js'
import type { MessageKey } from '../utils/translations.js'

type Step = 'phone' | 'otp' | 'name' | 'consent'

const STEPS: Step[] = ['phone', 'otp', 'name', 'consent']

export function RegisterPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { toast } = useToast()
  const { language, t } = useLanguage()
  const isResume = searchParams.get('resume') === 'registration'

  const [step, setStep] = useState<Step>(isResume ? 'consent' : 'phone')
  // Kept for people who go between /login and here. The resume effect below
  // still overrides this with `currentUser.phoneNumber` when applicable.
  const [phone, setPhone] = useState(() => getStoredPhone())
  const [otp, setOtp] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [consentGiven, setConsentGiven] = useState(false)
  const [problem, setProblem] = useState<MessageKey | null>(null)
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
      setProblem('auth.unavailable')
      return null
    }
    const currentUser = firebaseAuth.currentUser
    if (!currentUser) {
      setProblem('register.notSignedIn')
      return null
    }
    return { firebaseAuth, currentUser }
  }, [])

  const handleSendOtp = useCallback(async () => {
    const number = toSignInPhone(phone)
    if (!number) {
      setProblem('login.invalidPhone')
      return
    }
    const signedIn = signedInUser()
    if (!signedIn) return
    const { firebaseAuth, currentUser } = signedIn
    setProblem(null)
    setLoading(true)
    try {
      const recaptchaVerifier = new RecaptchaVerifier(firebaseAuth, 'recaptcha-container', {
        size: 'invisible',
      })
      setVerifier(recaptchaVerifier)
      const result = await linkWithPhoneNumber(currentUser, number, recaptchaVerifier)
      setConfirmationResult({ confirm: (code: string) => result.confirm(code) })
      setStep('otp')
    } catch (e: unknown) {
      console.error('[register] sending the verification code failed:', e)
      setProblem(authErrorKey(e, 'register.sendFailed'))
    } finally {
      setLoading(false)
    }
  }, [phone, signedInUser])

  const handleVerifyOtp = useCallback(async () => {
    if (!confirmationResult) return
    setProblem(null)
    setLoading(true)
    try {
      await confirmationResult.confirm(otp)
      setStep('name')
    } catch (e: unknown) {
      console.error('[register] verifying the code failed:', e)
      setProblem(authErrorKey(e, 'authError.invalidCode'))
    } finally {
      setLoading(false)
    }
  }, [confirmationResult, otp])

  const handleSaveName = useCallback(async () => {
    const signedIn = signedInUser()
    if (!signedIn) return
    const { currentUser } = signedIn
    setProblem(null)
    setLoading(true)
    try {
      await updateProfile(currentUser, { displayName })
      setStep('consent')
    } catch (e: unknown) {
      console.error('[register] saving the name failed:', e)
      setProblem(authErrorKey(e, 'register.saveNameFailed'))
    } finally {
      setLoading(false)
    }
  }, [displayName, signedInUser])

  const handleConsent = useCallback(async () => {
    if (!consentGiven) return
    setProblem(null)
    setLoading(true)
    try {
      await registerCitizen()
      sessionStorage.removeItem('bantayog_reg_phone')
      toast(t('register.welcome'), 'success')
      void navigate('/', { replace: true })
    } catch (e: unknown) {
      console.error('[register] registerCitizen failed:', e)
      setProblem(authErrorKey(e, 'register.failed'))
    } finally {
      setLoading(false)
    }
  }, [consentGiven, navigate, toast, t])

  return (
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-white">
      <div className="mx-auto max-w-lg pb-10">
        <SceneHeader
          title={t('register.title')}
          sky={skyForHour(new Date().getHours())}
          mood="happy"
          isCompact
          controls={<BackButton />}
        >
          <p className="mt-1">{t('profile.keep.body')}</p>
        </SceneHeader>
        <div id="recaptcha-container" />

        <div className="px-4 pt-5">
          <p className="m-0 text-sm font-bold text-surface-700">
            {t('register.step', { step: STEPS.indexOf(step) + 1, count: STEPS.length })}
          </p>
          <div className="mb-5 mt-1.5 flex gap-2" aria-hidden="true">
            {STEPS.map((s, index) => (
              <span
                key={s}
                className={`h-2 flex-1 rounded-full ${
                  index <= STEPS.indexOf(step) ? 'bg-brand-500' : 'bg-surface-200'
                }`}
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
              <PhoneInput
                label={t('register.phonePrompt')}
                value={phone}
                onChange={(next) => {
                  setPhone(next)
                  setProblem(null)
                }}
                problem={problem}
                isDisabled={loading}
              />
              <button type="submit" disabled={loading} className="btn btn--primary btn--full mt-4">
                {t(loading ? 'register.sending' : 'register.sendCode')}
              </button>
            </form>
          )}

          {step === 'otp' && (
            <div>
              <p
                id="register-otp-prompt"
                className="m-0 text-base font-bold leading-snug text-surface-900"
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
                className={`${FIELD_CLASS} text-center font-mono text-2xl tracking-[0.5em]`}
              />
              <Problem of={problem} />
              <button
                type="button"
                onClick={() => {
                  void handleVerifyOtp()
                }}
                disabled={loading || otp.length < 6}
                className="btn btn--primary btn--full mt-4"
              >
                {t(loading ? 'register.verifying' : 'register.verify')}
              </button>
            </div>
          )}

          {step === 'name' && (
            <div>
              <p
                id="register-name-prompt"
                className="m-0 text-base font-bold leading-snug text-surface-900"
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
                className={FIELD_CLASS}
              />
              <Problem of={problem} />
              <button
                type="button"
                onClick={() => {
                  void handleSaveName()
                }}
                disabled={loading || !displayName.trim()}
                className="btn btn--primary btn--full mt-4"
              >
                {t(loading ? 'register.saving' : 'register.saveName')}
              </button>
            </div>
          )}

          {step === 'consent' && (
            <div>
              <p className="m-0 text-base font-bold leading-snug text-surface-900">
                {t('register.linked')}
              </p>
              <div className="my-4 rounded-3xl bg-surface-100 p-4">
                <p className="m-0 text-base font-bold text-surface-900">
                  {t('register.privacyTitle')}
                </p>
                <p className="m-0 mt-1 text-[0.9375rem] leading-snug text-surface-900">
                  {t('register.privacyBody')}
                </p>
              </div>
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => {
                    setConsentGiven(e.target.checked)
                  }}
                  className="mt-0.5 h-6 w-6 shrink-0 accent-brand-600"
                />
                <span className="text-[0.9375rem] leading-snug text-surface-900">
                  {t('register.consent')}
                </span>
              </label>
              <Problem of={problem} />
              <button
                type="button"
                onClick={() => {
                  void handleConsent()
                }}
                disabled={!consentGiven}
                className="btn btn--primary btn--full mt-4"
              >
                {t('register.create')}
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
