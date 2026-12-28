import { Siren } from 'lucide-react'
import { t } from '../lib/language'
import styles from './Practice.module.css'

/** In danger for real, in the middle of a practice, the button on the screen would lie. */
export const RealDanger = () => (
  <p className={styles.real}>
    <Siren size={22} aria-hidden="true" />
    <span>{t('In real danger? This SOS goes nowhere. Stop the practice and call 911.')}</span>
  </p>
)
