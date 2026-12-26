import type { DispatchDoc } from '@bantayog/shared-validators'
import styles from './LifeSafetyBanner.module.css'

/** Dispatches from before the pin was marked say it only this way. */
function pinOf({ incident, lifeSafety }: Pick<DispatchDoc, 'incident' | 'lifeSafety'>) {
  return incident?.pin ?? (lifeSafety?.reporterOnScene === false ? 'caller' : 'exact')
}

const WRONG = {
  caller: 'It shows where the caller is, not the people.',
  town: 'It shows only the middle of the town.',
  disputed: 'The callers mean different places.',
}

/** Where to go in words, and a warning when the pin is not where the people are. */
export function PlaceNote({
  dispatch,
}: {
  dispatch: Pick<DispatchDoc, 'incident' | 'lifeSafety'>
}) {
  const pin = pinOf(dispatch)
  const landmark = dispatch.incident?.landmark
  if (pin === 'exact' && !landmark) return null
  return (
    <section
      role={pin === 'exact' ? undefined : 'alert'}
      aria-label="Where to go"
      className={pin === 'exact' ? styles.place : styles.banner}
    >
      {pin !== 'exact' && (
        <p className={styles.warning}>
          ⚠ The map pin may be wrong. {WRONG[pin]} Ask the office where to go.
        </p>
      )}
      {landmark && (
        <p className={styles.warning}>
          Near: <strong>{landmark}</strong>
        </p>
      )}
    </section>
  )
}
