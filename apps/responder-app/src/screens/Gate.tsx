import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { CloudOff, LoaderCircle, LogOut, Phone, RotateCw, ShieldX } from 'lucide-react'
import { useAuth } from '@bantayog/shared-ui'
import { Button, ButtonLink } from '../components/ui'
import type { Account } from '../data/account'
import { t } from '../lib/language'
import styles from './Page.module.css'

const SLOW_MS = 5_000

/** Everybody who is not in yet. It always says why, and what to do. */
export function Gate({ state }: { state: Exclude<Account['state'], 'in'> }) {
  if (state === 'out') return <Navigate to="/login" replace />
  if (state === 'needs_second_step') return <Navigate to="/totp-enroll" replace />
  if (state === 'checking') return <Checking />
  return <Closed isResponder={state === 'cannot_check'} />
}

function Checking() {
  const [isSlow, setIsSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsSlow(true)
    }, SLOW_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [])
  return (
    <main className={styles.page}>
      <LoaderCircle size={48} aria-hidden="true" />
      <h1 role="status">{t('Opening…')}</h1>
      {isSlow && (
        <>
          <p className={styles.text}>{t('The signal is weak. It keeps trying.')}</p>
          <ButtonLink look="call" icon={Phone} href="tel:911">
            {t('Call 911')}
          </ButtonLink>
        </>
      )}
    </main>
  )
}

function Closed({ isResponder }: { isResponder: boolean }) {
  const { refreshClaims, signOut } = useAuth()
  const Icon = isResponder ? CloudOff : ShieldX
  return (
    <main className={styles.page}>
      <Icon size={56} aria-hidden="true" />
      <h1 role="alert">
        {isResponder ? t('No signal to check your account') : t('This account is not a responder')}
      </h1>
      <p className={styles.text}>
        {isResponder
          ? t('The first time on this phone needs signal. After that it opens without.')
          : t('Ask your agency to add you, or sign in with another account.')}
      </p>
      {isResponder && (
        <Button look="go" icon={RotateCw} onClick={() => void refreshClaims()}>
          {t('Try again')}
        </Button>
      )}
      <Button icon={LogOut} onClick={() => void signOut()}>
        {t('Use another account')}
      </Button>
    </main>
  )
}
