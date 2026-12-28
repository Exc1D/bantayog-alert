import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { LifeBuoy, Map, User } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import styles from './Page.module.css'

const TABS = [
  { to: '/', icon: LifeBuoy, words: 'Now' },
  { to: '/around', icon: Map, words: 'Around me' },
  { to: '/me', icon: User, words: 'Me' },
]

export function Frame({ children }: { children: ReactNode }) {
  return (
    <div className={styles.app}>
      <StatusBar />
      <main className={styles.page}>{children}</main>
      <nav className={styles.tabs} aria-label="Pages">
        {TABS.map(({ to, icon: Icon, words }) => (
          <NavLink key={to} to={to} end={to === '/'} className={styles.tab ?? ''}>
            <Icon size={26} aria-hidden="true" />
            {words}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
