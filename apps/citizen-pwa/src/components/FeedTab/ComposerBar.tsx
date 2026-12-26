import { UserRound } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { SituationCondition } from '../../services/situation-updates.js'
import { CONDITIONS } from './conditions.js'

/** What people post about most: one tap away, like the shortcuts under a status box. */
const SHORTCUTS = ['flooding', 'power_outage', 'blocked_road'] as const

export function ComposerBar({
  isEmergency,
  onOpen,
}: {
  isEmergency: boolean
  onOpen: (condition: SituationCondition | '') => void
}) {
  const { t } = useLanguage()
  return (
    <section className={`bg-white px-4 pt-3 ${isEmergency ? 'short:pb-3' : ''}`}>
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-600 large:hidden">
          <UserRound size={24} aria-hidden="true" />
        </span>
        <button
          type="button"
          onClick={() => {
            onOpen('')
          }}
          className="min-h-12 min-w-0 flex-1 rounded-full border-2 border-solid border-surface-200 bg-white px-5 large:px-4 text-left text-base font-semibold text-surface-700 active:bg-surface-100"
        >
          {t('feed.compose')}
        </button>
      </div>
      <div
        role="group"
        aria-label={t('feed.quick')}
        className={`mt-2.5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,6.2rem),1fr))] border-t border-surface-200 ${
          isEmergency ? 'short:hidden' : ''
        }`}
      >
        {SHORTCUTS.map((condition) => {
          const { icon: Icon, color, labelKey } = CONDITIONS[condition]
          return (
            <button
              key={condition}
              type="button"
              onClick={() => {
                onOpen(condition)
              }}
              className="flex min-h-12 flex-col items-center gap-1 border-0 bg-transparent px-1 pb-1 pt-2.5 text-center text-sm font-bold leading-tight text-surface-900 active:bg-surface-100"
            >
              <span className="shrink-0" style={{ color }}>
                <Icon size={20} />
              </span>
              {t(labelKey)}
            </button>
          )
        })}
      </div>
    </section>
  )
}
