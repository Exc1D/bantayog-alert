import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { LifeBuoy, Map, User } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { useRunningJob } from '../data/Jobs'
import { SosButton } from '../job/SosButton'
import { t } from '../lib/language'
import styles from './Page.module.css'

const TABS = [
  { to: '/', icon: LifeBuoy, words: 'Now' },
  { to: '/around', icon: Map, words: 'Around me' },
  { to: '/me', icon: User, words: 'Me' },
] as const

interface Props {
  children: ReactNode
  /** Always in sight, above the tabs. While on a job it is SOS, on every page. */
  foot?: ReactNode
}

export function Frame({ children, foot }: Props) {
  const running = useRunningJob()
  const always = foot ?? (running && <SosButton job={running} />)
  return (
    <div className={styles.app}>
      <StatusBar />
      <main className={styles.page}>{children}</main>
      {always && <div className={styles.foot}>{always}</div>}
      <nav className={styles.tabs} aria-label={t('Pages')}>
        {TABS.map(({ to, icon: Icon, words }) => (
          <NavLink key={to} to={to} end={to === '/'} className={styles.tab ?? ''}>
            <Icon size={26} aria-hidden="true" />
            {t(words)}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
