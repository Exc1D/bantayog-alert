import type { DispatchLifeSafety } from '@bantayog/shared-validators'
import styles from './LifeSafetyBanner.module.css'

/**
 * What the reporter told us about people at risk, copied onto the dispatch.
 * Shown before accepting: "trapped" changes what a team brings to the scene.
 */
export function LifeSafetyBanner({ lifeSafety }: { lifeSafety: DispatchLifeSafety | undefined }) {
  if (!lifeSafety) return null
  return (
    <section role="alert" aria-label="Life safety" className={styles.banner}>
      <ul className={styles.flags}>
        {lifeSafety.trapped && <li>⚠ People trapped</li>}
        {lifeSafety.injured && <li>✚ People injured</li>}
      </ul>
      {lifeSafety.urgencyReason && (
        <p className={styles.reason}>Reporter: “{lifeSafety.urgencyReason}”</p>
      )}
    </section>
  )
}
