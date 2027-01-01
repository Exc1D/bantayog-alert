import { PhoneCall, UserRoundX, UsersRound, type LucideIcon } from 'lucide-react'
import { Notice } from '../components/ui'
import type { Job } from '../data/job'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { clock } from '../lib/words'
import styles from './Job.module.css'

type State = NonNullable<Job['help']>['state'] | 'nobody'

const LINES: Record<State, { icon: LucideIcon; words: Words; tone: 'good' | 'plain' | 'warn' }> = {
  called: { icon: PhoneCall, tone: 'plain', words: '{who}: called, no answer yet' },
  coming: { icon: UsersRound, tone: 'good', words: '{who}: coming to help you' },
  there: { icon: UsersRound, tone: 'good', words: '{who}: at the scene to help you' },
  cannot_come: { icon: UserRoundX, tone: 'warn', words: '{who}: cannot come. Call the office.' },
  nobody: {
    ...{ icon: UserRoundX, tone: 'warn' },
    words: 'The office sends nobody else for now. Call them if you still need help.',
  },
}

/** What became of their last call for help. Null as long as nobody has decided. */
export function helpState({ backupAt, help, handledAt = 0 }: Job): State | null {
  if (backupAt === undefined) return null
  if (help && help.at > backupAt) return help.state
  return handledAt > backupAt ? 'nobody' : null
}

/** They asked for help and wait. "Is anybody coming?" must not need a phone call. */
export function HelpLine({ job }: { job: Job }) {
  const state = helpState(job)
  const { backupAt = 0, backupWhat = 'more help', help } = job
  if (!state) return null
  const { icon, words, tone } = LINES[state]
  return (
    <Notice className={styles.help} tone={tone} icon={icon} role="status">
      <span className={styles.strong}>{t(words, { who: help?.who.join(', ') ?? '' })}</span>
      <p className={`${styles.soft ?? ''} ${styles.extra ?? ''}`}>
        {t('You need: {what} ({time})', {
          ...{ what: translated(backupWhat), time: clock(backupAt) },
        })}
      </p>
    </Notice>
  )
}
