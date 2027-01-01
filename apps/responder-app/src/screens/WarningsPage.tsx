import { useNavigate } from 'react-router-dom'
import { ArrowLeft, CloudOff } from 'lucide-react'
import { Button, Notice } from '../components/ui'
import { useNow } from '../hooks/useNow'
import { useOfficialAlerts } from '../hooks/useOfficialAlerts'
import { t } from '../lib/language'
import { ago, typeName } from '../lib/words'
import { Frame } from './Frame'
import styles from './Page.module.css'

export function WarningsPage() {
  const navigate = useNavigate()
  const { alerts, loading, error, retry } = useOfficialAlerts()
  const now = useNow()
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
        {alerts.map((alert) => (
          <li key={alert.id} className={styles.item}>
            <strong>{typeName(alert.hazardType)}</strong>
            <p className={styles.text}>{alert.message}</p>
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
