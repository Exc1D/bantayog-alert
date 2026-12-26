import { Link } from 'react-router-dom'
import { useLanguage } from '../../hooks/useLanguage.js'
import { Bantay } from '../HomeTab/Bantay.js'
import { moodFor, statusMessage } from '../HomeTab/town-message.js'
import type { TownStatus } from '../HomeTab/town-status.js'

/** Bantay sums up the town while no pin is open. Same words as on Home. */
export function TownBubble({
  status,
  now,
  place,
  checkedAt,
  hasDonePins,
}: {
  status: TownStatus
  now: number
  place: string
  checkedAt: number | null
  hasDonePins: boolean
}) {
  const { t } = useLanguage()
  const { title, body } = statusMessage(status, { place, now, checkedAt }, t)
  return (
    <div className="relative">
      <Bantay
        mood={moodFor(status)}
        className="pointer-events-none -mb-3 ml-auto mr-3 block h-[104px] w-auto short:h-20"
      />
      <section
        role="status"
        data-status={status.kind}
        className="relative rounded-[26px] bg-white px-5 pb-4 pt-3 text-surface-900 shadow-lg"
      >
        <h1 className="m-0 font-display text-[22px] font-extrabold leading-tight">{title}</h1>
        {body ? <p className="m-0 mt-0.5 line-clamp-2 text-[15px] leading-snug">{body}</p> : null}
        {status.kind === 'alert' ? (
          <Link
            to="/alerts"
            className="chunky mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-surface-900 px-4 pb-1 text-base font-bold text-white no-underline"
          >
            {t('home.now.viewAlert')}
          </Link>
        ) : (
          <p className="m-0 mt-1 text-sm leading-snug text-surface-700">
            {t(
              status.kind === 'active' ? 'map.tapPin' : hasDonePins ? 'map.donePins' : 'map.noPins',
            )}
          </p>
        )}
      </section>
    </div>
  )
}
