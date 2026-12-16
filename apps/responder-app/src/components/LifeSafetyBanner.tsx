import {
  PEOPLE_POSITION_LABELS,
  VULNERABLE_GROUP_LABELS,
  type DispatchLifeSafety,
} from '@bantayog/shared-validators'
import styles from './LifeSafetyBanner.module.css'

/**
 * What the reporter told us about people at risk, copied onto the dispatch.
 * Shown before accepting: "trapped", "4 people" and "on the roof" change what
 * a team brings to the scene.
 */
export function LifeSafetyBanner({ lifeSafety }: { lifeSafety: DispatchLifeSafety | undefined }) {
  if (!lifeSafety) return null
  const { peopleNeedingHelp, vulnerableGroups = [], peoplePosition } = lifeSafety
  return (
    <section role="alert" aria-label="Life safety" className={styles.banner}>
      <ul className={styles.flags}>
        {lifeSafety.trapped && <li>⚠ People trapped</li>}
        {lifeSafety.injured && <li>✚ People injured</li>}
        {peopleNeedingHelp !== undefined && (
          <li>
            👥{' '}
            {peopleNeedingHelp === 1
              ? '1 person needs help'
              : `${String(peopleNeedingHelp)} people need help`}
          </li>
        )}
      </ul>
      {(vulnerableGroups.length > 0 || peoplePosition) && (
        <dl className={styles.details}>
          {vulnerableGroups.length > 0 && (
            <>
              <dt>Vulnerable</dt>
              <dd>{vulnerableGroups.map((group) => VULNERABLE_GROUP_LABELS[group]).join(' · ')}</dd>
            </>
          )}
          {peoplePosition && (
            <>
              <dt>Where</dt>
              <dd>{PEOPLE_POSITION_LABELS[peoplePosition]}</dd>
            </>
          )}
        </dl>
      )}
      {lifeSafety.reporterOnScene === false && (
        <p className={styles.reason}>
          The reporter is not with them: the map pin and the callback number are the
          reporter&apos;s, not the people&apos;s.
        </p>
      )}
      {lifeSafety.urgencyReason && (
        <p className={styles.reason}>Reporter: “{lifeSafety.urgencyReason}”</p>
      )}
    </section>
  )
}
