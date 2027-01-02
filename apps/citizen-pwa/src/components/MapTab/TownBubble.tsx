import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'
import { AlertElsewhere } from '../HomeTab/AlertRow.js'
import { AlertFactLines } from '../AlertFactLines.js'
import { Bantay } from '@bantayog/shared-ui/bantay'
import { moodFor, statusMessage } from '../HomeTab/town-message.js'
import type { TownStatus } from '../HomeTab/town-status.js'
import { Eyebrow } from '../HomeTab/TownStatusScene.js'

function guideKey(isActive: boolean, hasDonePins: boolean): MessageKey {
  if (isActive) return 'map.tapPin'
  return hasDonePins ? 'map.donePins' : 'map.noPins'
}

/** On a calm map every pin is over: nothing here may sound live. */
function showKey(isActive: boolean, pinCount: number): MessageKey {
  if (!isActive) return 'map.showDone'
  return pinCount === 1 ? 'map.showPin' : 'map.showPins'
}

function PinGuide({
  isActive,
  hasDonePins,
  pinCount,
  onShowPins,
}: {
  isActive: boolean
  hasDonePins: boolean
  pinCount: number
  onShowPins: () => void
}) {
  const { t } = useLanguage()
  return (
    <>
      <p className="m-0 mt-1 text-sm leading-snug text-surface-700">
        {t(guideKey(isActive, hasDonePins))}
      </p>
      {pinCount > 0 ? (
        <button type="button" onClick={onShowPins} className="btn btn--primary btn--full mt-3">
          {t(showKey(isActive, pinCount))}
        </button>
      ) : null}
    </>
  )
}

/** He does not laugh above a closed bridge. */
function moodWith(roadCount: number, status: TownStatus): ReturnType<typeof moodFor> {
  const mood = moodFor(status)
  return roadCount > 0 && mood === 'happy' ? 'alert' : mood
}

function Elsewhere({ status }: { status: TownStatus }) {
  if (!('alertElsewhere' in status) || !status.alertElsewhere) return null
  return (
    <div className="mt-2 overflow-hidden rounded-2xl">
      <AlertElsewhere alert={status.alertElsewhere} />
    </div>
  )
}

function RoadsLine({ count }: { count: number }) {
  const { t } = useLanguage()
  if (count === 0) return null
  return (
    <p className="m-0 mt-0.5 text-[0.9375rem] font-bold leading-snug">
      {t(count === 1 ? 'roads.countOne' : 'roads.countMany', { count })}.
    </p>
  )
}

/** Bantay sums up the town while no pin is open. Same words as on Home. */
export function TownBubble({
  status,
  now,
  place,
  checkedAt,
  hasDonePins,
  pinCount,
  roadCount,
  onShowPins,
  credit,
}: {
  status: TownStatus
  now: number
  place: string
  checkedAt: number | null
  hasDonePins: boolean
  pinCount: number
  roadCount: number
  onShowPins: () => void
  credit: ReactNode
}) {
  const { t } = useLanguage()
  const { title, body, warning } = statusMessage(status, { place, now, checkedAt }, t)
  // The alert opens in full, and the pins tell the rest. Only an old list needs saying.
  const isObvious = status.kind === 'alert' || (status.kind === 'active' && !status.isStale)
  return (
    <div className="relative">
      <div className="flex items-end justify-between">
        {credit}
        <Bantay
          mood={moodWith(roadCount, status)}
          className="pointer-events-none -mb-3 mr-3 block h-[104px] w-auto shrink-0 short:h-20 large:hidden"
        />
      </div>
      <section
        role="status"
        data-status={status.kind}
        className="relative rounded-[26px] bg-white px-5 pb-4 pt-3 text-surface-900 shadow-lg large:max-h-[42dvh] large:overflow-y-auto"
      >
        {status.kind === 'alert' ? <Eyebrow status={status} now={now} /> : null}
        <h1 className="m-0 font-display text-[min(1.375rem,7.5vw)] font-extrabold leading-tight">
          {title}
        </h1>
        {status.kind === 'alert' ? (
          <AlertFactLines alert={status.alert} className="mt-0.5 text-[0.9375rem]" />
        ) : null}
        {body && !isObvious ? (
          <p className="m-0 mt-0.5 line-clamp-2 text-[0.9375rem] leading-snug">{body}</p>
        ) : null}
        {warning ? (
          <p className="m-0 mt-0.5 text-[0.9375rem] font-bold leading-snug">{warning}</p>
        ) : null}
        <RoadsLine count={roadCount} />
        <Elsewhere status={status} />
        {status.kind === 'alert' ? (
          <Link
            to="/alerts"
            className="chunky mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-surface-900 px-4 pb-3 pt-2 text-center text-base leading-tight font-bold text-white no-underline"
          >
            {t('home.now.viewAlert')}
          </Link>
        ) : (
          <PinGuide
            isActive={status.kind === 'active'}
            hasDonePins={hasDonePins}
            pinCount={pinCount}
            onShowPins={onShowPins}
          />
        )}
      </section>
    </div>
  )
}
