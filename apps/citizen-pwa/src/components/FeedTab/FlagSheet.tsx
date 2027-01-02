import { FLAG_REASONS, type FlagReason } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { SituationUpdate } from '../../services/situation-updates.js'
import { Sheet } from '../Sheet.js'
import { ownWords } from './group-posts.js'

/** The office looks first at what shows somebody's home or number, so it has to know. */
export function FlagSheet({
  post,
  onFlag,
  onClose,
}: {
  post: SituationUpdate
  onFlag: (why: FlagReason) => void
  onClose: () => void
}) {
  const { t } = useLanguage()
  const words = ownWords(post)
  return (
    <Sheet title={t('feed.flag.title')} closeLabel={t('common.close')} onClose={onClose}>
      {words ? (
        <p className="m-0 mt-2 line-clamp-2 break-words text-[0.9375rem] leading-snug text-surface-700">
          “{words}”
        </p>
      ) : null}
      <div className="mt-4 grid grid-cols-1 gap-2">
        {FLAG_REASONS.map((why) => (
          <button
            key={why}
            type="button"
            onClick={() => {
              onFlag(why)
            }}
            className="min-h-14 rounded-2xl border-2 border-solid border-surface-200 bg-white px-4 py-2 text-left text-base font-bold leading-snug text-surface-900 active:bg-surface-100"
          >
            {t(`feed.flag.${why}`)}
          </button>
        ))}
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 border-0 bg-transparent text-base font-bold text-surface-900"
        >
          {t('common.cancel')}
        </button>
      </div>
    </Sheet>
  )
}
