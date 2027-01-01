import { useNavigate } from 'react-router-dom'
import { ArrowLeft, CircleCheck, CloudOff } from 'lucide-react'
import { warningName } from '@bantayog/shared-validators'
import { Button, Notice } from '../components/ui'
import { useNow } from '../hooks/useNow'
import { isOver, useOfficialAlerts } from '../hooks/useOfficialAlerts'
import { currentLanguage, t } from '../lib/language'
import { ago } from '../lib/words'
import { Frame } from './Frame'
import styles from './Page.module.css'

export function WarningsPage() {
  const navigate = useNavigate()
  const { alerts, loading, error, retry } = useOfficialAlerts()
  const now = useNow()
  // The ones that still count come first.
  const sorted = [...alerts].sort((a, b) => Number(isOver(a, now)) - Number(isOver(b, now)))
  return (
    <Frame>
      <h1>{t('Official warnings')}</h1>
      {error !== null && (
        <Notice tone="warn" icon={CloudOff} role="alert">
          {t('These may be old. The newest could not be loaded.')}
          <Button onClick={retry}>{t('Try again')}</Button>
        </Notice>
      )}
      {alerts.length === 0 && error === null && (
        <p className={styles.text}>
          {loading ? t('Loading…') : t('The office has sent no warning in this app.')}
        </p>
      )}
      <ul className={styles.list}>
        {sorted.map((alert) => (
          <li key={alert.id} className={styles.item}>
            <strong>{warningName(alert.hazardType, currentLanguage())}</strong>
            {isOver(alert, now) && (
              <p className={styles.over}>
                <CircleCheck size={22} aria-hidden="true" />
                <span>
                  {t('It is over.')} {alert.overNote}
                </span>
              </p>
            )}
            <p className={isOver(alert, now) ? styles.soft : styles.text}>{alert.message}</p>
            <p className={styles.soft}>
              {t('Sent {ago}', { ago: ago(alert.publishedAtMillis, now) })}
            </p>
          </li>
        ))}
      </ul>
      <Button icon={ArrowLeft} onClick={() => void navigate(-1)}>
        {t('Go back')}
      </Button>
    </Frame>
  )
}
