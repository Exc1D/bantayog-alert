import { useId, useState } from 'react'
import { CircleX } from 'lucide-react'
import type { Verdict } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import { compactTimeKey } from '../../lib/time-ago.js'

/** About two lines: then the red bar and the words stay on one screen. */
const SHORT_RUMOUR = 80

/**
 * A rumour that the office answered. The words of it stand inside the answer,
 * so that no part of the post can be read, or photographed, as if it was true.
 */
export function Untrue({
  verdict: { office, words, at },
  rumour,
}: {
  verdict: Verdict
  rumour: string
}) {
  const { t } = useLanguage()
  const [isWhole, setIsWhole] = useState(rumour.length <= SHORT_RUMOUR)
  const rumourId = useId()
  const ago = compactTimeKey(at)
  return (
    <div className="mt-3 bg-[#FFE9E3]">
      <p className="m-0 flex items-center gap-3 bg-danger-600 px-4 py-3 text-white">
        <CircleX size={34} aria-hidden="true" className="shrink-0 large:hidden" />
        <span className="min-w-0">
          <strong className="block font-display text-[1.625rem] font-extrabold leading-tight">
            {t('feed.verdict.false')}
          </strong>{' '}
          <span className="block text-base font-bold leading-snug">
            {t('feed.verdict.says', { office })}, {t(ago.key, { count: ago.count })}
          </span>
        </span>
      </p>
      <p className="m-0 whitespace-pre-wrap break-words px-4 pt-3 text-lg font-bold leading-snug">
        {words}
      </p>
      <div className="px-4 pb-4 pt-3">
        <div className="border-0 border-l-4 border-solid border-danger-600 pl-3">
          <p className="m-0 text-sm font-bold leading-snug">{t('feed.verdict.rumour')}</p>
          <p
            id={rumourId}
            className={`m-0 mt-1 whitespace-pre-wrap break-words text-base leading-snug text-surface-700 ${isWhole ? '' : 'line-clamp-2'}`}
          >
            {rumour}
          </p>
          {isWhole ? null : (
            <button
              type="button"
              aria-controls={rumourId}
              onClick={() => {
                setIsWhole(true)
              }}
              className="min-h-11 border-0 bg-transparent p-0 text-left text-base font-bold text-surface-900 underline underline-offset-4"
            >
              {t('feed.verdict.whole')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
