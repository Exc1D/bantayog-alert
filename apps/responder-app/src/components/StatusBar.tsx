import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CloudOff, House, LoaderCircle, Map, Menu, Moon, Sun, User, Wifi } from 'lucide-react'
import { useJobs } from '../data/Jobs'
import type { Line } from '../data/useOpenJobs'
import { currentLook, setLook } from '../lib/look'
import { t } from '../lib/language'
import { Button, Sheet } from './ui'
import styles from './StatusBar.module.css'

const LINES = {
  live: { icon: Wifi, words: 'Connected' },
  checking: { icon: LoaderCircle, words: 'Connecting…' },
  lost: { icon: CloudOff, words: 'No signal. Taps are saved' },
} as const satisfies Record<Line, unknown>

/** On top of every screen: can the office and I hear each other? */
export function StatusBar({ menu = false }: { menu?: boolean }) {
  const { line } = useJobs()
  const [look, setLookNow] = useState(currentLook)
  const { icon: Icon, words } = LINES[line]
  const other = look === 'sun' ? 'night' : 'sun'
  return (
    <header className={styles.bar}>
      <span className={`${styles.line ?? ''} ${styles[line] ?? ''}`} role="status">
        <Icon size={20} strokeWidth={2.6} aria-hidden="true" />
        {t(words)}
      </span>
      <button
        type="button"
        className={styles.tool}
        aria-label={other === 'sun' ? t('Brighter, for sunlight') : t('Darker, for the night')}
        onClick={() => {
          setLook(other)
          setLookNow(other)
        }}
      >
        {other === 'sun' ? <Sun size={24} /> : <Moon size={24} />}
      </button>
      {menu && <MoreMenu />}
    </header>
  )
}

const PAGES = [
  { to: '/around#help', icon: House, words: 'Where to bring people, hospital' },
  { to: '/around', icon: Map, words: 'What happens around me' },
  { to: '/alerts', icon: Bell, words: 'Official warnings' },
  { to: '/me', icon: User, words: 'Me and my past jobs' },
] as const

function MoreMenu() {
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className={styles.tool}
        aria-label={t('Other pages')}
        onClick={() => {
          setIsOpen(true)
        }}
      >
        <Menu size={26} />
      </button>
      {isOpen && (
        <Sheet
          title={t('Your job stays open')}
          onClose={() => {
            setIsOpen(false)
          }}
        >
          {PAGES.map(({ to, icon, words }) => (
            <Button key={to} start icon={icon} onClick={() => void navigate(to)}>
              {t(words)}
            </Button>
          ))}
        </Sheet>
      )}
    </>
  )
}
