import { useNavigate } from 'react-router-dom'
import { ArrowLeft, CircleCheck, Clock, CloudOff } from 'lucide-react'
import { Button, Notice } from '../components/ui'
import { useNow } from '../hooks/useNow'
import {
  byDanger,
  factsOf,
  headlineOf,
  isFor,
  isOver,
  mayStillHold,
  MOST_WARNINGS,
  useOfficialAlerts,
  type OfficialAlertItem,
} from '../hooks/useOfficialAlerts'
import { useTownNow } from '../hooks/useTownNow'
import { t } from '../lib/language'
import { townsText } from '../lib/towns'
import { ago } from '../lib/words'
import { Frame } from './Frame'
import styles from './Page.module.css'

/** What is over comes last. Their own town first. */
const rank = (alert: OfficialAlertItem, now: number, townId: string | undefined) =>
  (mayStillHold(alert, now) ? 0 : 2) + (isFor(alert, townId) ? 0 : 1)

export function WarningsPage() {
  const navigate = useNavigate()
  const { alerts, loading, error, savedAt, isUnknown, retry } = useOfficialAlerts()
  const townId = useTownNow()
  const now = useNow()
  const worstFirst = byDanger(now)
  const sorted = [...alerts].sort(
    (a, b) => rank(a, now, townId) - rank(b, now, townId) || worstFirst(a, b),
  )
  return (
    <Frame>
      <h1>{t('Official warnings')}</h1>
      {savedAt !== null && (
        <Notice tone="warn" icon={CloudOff} role="status">
          {t('Saved {ago}. There may be newer ones.', { ago: ago(savedAt, now) })}
          {error !== null && <Button onClick={retry}>{t('Try again')}</Button>}
        </Notice>
      )}
      {isUnknown && (
        <Notice tone="warn" icon={CloudOff} role="status">
          {t('Not loaded yet. Call the office.')}
          {error !== null && <Button onClick={retry}>{t('Try again')}</Button>}
        </Notice>
      )}
      {alerts.length === 0 && !isUnknown && savedAt === null && (
        <p className={styles.text}>
          {loading ? t('Loading…') : t('The office has sent no warning in this app.')}
        </p>
      )}
      <ul className={styles.list}>
        {sorted.map((alert) => (
          <Warning key={alert.id} alert={alert} now={now} />
        ))}
      </ul>
      {alerts.length >= MOST_WARNINGS && (
        <p className={styles.soft}>{t('Older warnings are not shown here. Ask the office.')}</p>
      )}
      <Button icon={ArrowLeft} onClick={() => void navigate(-1)}>
        {t('Go back')}
      </Button>
    </Frame>
  )
}

function Warning({ alert, now }: { alert: OfficialAlertItem; now: number }) {
  const isPast = isOver(alert, now)
  return (
    <li className={styles.item}>
      <strong>{headlineOf(alert)}</strong>
      <span className={styles.towns}>{townsText(alert.affectedMunicipalityIds)}</span>
      {factsOf(alert).map((fact) => (
        <strong key={fact}>{fact}</strong>
      ))}
      {isPast && <HowItEnded overNote={alert.overNote} />}
      <p className={isPast ? styles.soft : styles.text}>{alert.message}</p>
      <p className={styles.soft}>
        {t(alert.details?.changedAt === undefined ? 'Sent {ago}' : 'Changed {ago}', {
          ago: ago(alert.publishedAtMillis, now),
        })}
      </p>
    </li>
  )
}

/** Only the office can say that a danger is over. A clock cannot. */
function HowItEnded({ overNote }: { overNote: string | undefined }) {
  const isEnded = overNote !== undefined
  const Icon = isEnded ? CircleCheck : Clock
  return (
    <p className={styles.over} data-ended={isEnded}>
      <Icon size={22} aria-hidden="true" />
      <span>
        {isEnded
          ? `${t('It is over.')} ${overNote}`
          : t('Its end time has passed. The office has not said that it is over.')}
      </span>
    </p>
  )
}
