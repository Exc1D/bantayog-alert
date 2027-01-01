import { useState, type SyntheticEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  getMultiFactorResolver,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  TotpMultiFactorGenerator,
  type MultiFactorError,
  type MultiFactorResolver,
  type UserCredential,
} from 'firebase/auth'
import { ArrowLeft, CircleAlert, KeyRound, LogIn, MailCheck } from 'lucide-react'
import { auth } from '../app/firebase'
import { LanguageButton } from '../components/LanguageButton'
import { Button, Notice } from '../components/ui'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import styles from '../screens/Page.module.css'

const codeOf = (err: unknown) => String((err as { code?: unknown } | null)?.code)

const WORDS: Record<string, Words> = {
  'auth/invalid-credential': 'The email or the password is wrong.',
  'auth/wrong-password': 'The email or the password is wrong.',
  'auth/user-not-found': 'The email or the password is wrong.',
  'auth/invalid-email': 'This is not a whole email address.',
  'auth/invalid-verification-code': 'The code is wrong or too old. Type the newest one.',
  'auth/code-expired': 'The code is wrong or too old. Type the newest one.',
  'auth/totp-challenge-timeout': 'That took too long. Sign in again.',
  'auth/user-disabled': 'Your agency has closed this account. Ask them.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes.',
  'auth/network-request-failed': 'No signal. Try again when you have some.',
}

export function LoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  /** The password was right, and Firebase now wants the code. */
  const [second, setSecond] = useState<MultiFactorResolver | null>(null)
  const [error, setError] = useState<Words | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [isLinkSent, setIsLinkSent] = useState(false)

  async function open({ user }: UserCredential) {
    // Accounts on this computer's test server have no role.
    if (import.meta.env.VITE_USE_EMULATOR !== 'true') {
      const { claims } = await user.getIdTokenResult(true)
      if (claims.role !== 'responder') {
        await signOut(auth)
        setSecond(null)
        setError('This account is not a responder. Ask your agency.')
        return
      }
    }
    void navigate('/', { replace: true })
  }

  async function signIn() {
    if (second) {
      const factor = second.hints.find(({ factorId }) => factorId === 'totp')
      if (!factor) {
        setError('This account needs a code this app cannot ask for. Ask your agency.')
        return
      }
      const answer = TotpMultiFactorGenerator.assertionForSignIn(factor.uid, code)
      await open(await second.resolveSignIn(answer))
      return
    }
    try {
      await open(await signInWithEmailAndPassword(auth, email.trim(), password))
    } catch (err) {
      if (codeOf(err) !== 'auth/multi-factor-auth-required') throw err
      setSecond(getMultiFactorResolver(auth, err as MultiFactorError))
    }
  }

  function submit(event: SyntheticEvent) {
    event.preventDefault()
    setError(null)
    setIsBusy(true)
    signIn()
      .catch((err: unknown) => {
        console.error('[sign-in] failed', err)
        setCode('')
        if (codeOf(err) === 'auth/totp-challenge-timeout') setSecond(null)
        setError(WORDS[codeOf(err)] ?? 'That did not work. Try again.')
      })
      .finally(() => {
        setIsBusy(false)
      })
  }

  function sendLink() {
    setError(null)
    setIsLinkSent(false)
    if (!email.trim()) {
      setError('Type your email above first.')
      return
    }
    setIsBusy(true)
    sendPasswordResetEmail(auth, email.trim())
      .then(() => {
        setIsLinkSent(true)
      })
      .catch((err: unknown) => {
        console.error('[sign-in] no password link', err)
        setError(WORDS[codeOf(err)] ?? 'That did not work. Try again.')
      })
      .finally(() => {
        setIsBusy(false)
      })
  }

  return (
    <main className={styles.page}>
      <img src="/icons/icon-192.png" width={72} height={72} alt="" />
      <h1>{t('Bantayog Alert for responders')}</h1>
      {error !== null && (
        <Notice tone="risk" icon={CircleAlert} role="alert">
          {t(error)}
        </Notice>
      )}
      {isLinkSent && (
        <Notice tone="good" icon={MailCheck} role="status">
          {t('Look in your email. Open the link there to choose a password, then sign in here.')}
        </Notice>
      )}
      <form className={styles.list} onSubmit={submit}>
        {second ? (
          <label key="code" className={styles.field}>
            {t('The 6 numbers from your authenticator app')}
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, ''))
              }}
              required
            />
          </label>
        ) : (
          <>
            <label className={styles.field}>
              {t('Email')}
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                }}
                required
              />
            </label>
            <label className={styles.field}>
              {t('Password')}
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                }}
                required
              />
            </label>
          </>
        )}
        <Button type="submit" look="go" icon={LogIn} disabled={isBusy}>
          {isBusy ? t('One moment…') : t('Sign in')}
        </Button>
        {!second && (
          <Button icon={KeyRound} onClick={sendLink} disabled={isBusy}>
            {t('Forgot your password?')}
          </Button>
        )}
        {second && (
          <Button
            icon={ArrowLeft}
            onClick={() => {
              setSecond(null)
              setCode('')
              setError(null)
            }}
          >
            {t('Use another account')}
          </Button>
        )}
      </form>
      <p className={styles.soft}>
        {second
          ? t('Lost the phone with the numbers? Ask your agency.')
          : t('Your agency makes your account. They can also send the link again.')}
      </p>
      <LanguageButton />
    </main>
  )
}
