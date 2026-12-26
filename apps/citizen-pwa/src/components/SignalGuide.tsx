import type { AlertDoc } from '@bantayog/shared-types'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../hooks/useLanguage.js'
import { signalOf, stormSky, type SignalLevel } from '../lib/wind-signal.js'
import type { TownGift } from './HomeTab/daily-questions.js'
import type { MessageKey } from '../utils/translations.js'
import { TownScene } from './HomeTab/TownScene.js'

const NO_GIFTS: readonly TownGift[] = []

const TILES: Record<SignalLevel, string> = {
  1: 'bg-[#8FD6F5] text-surface-900',
  2: 'bg-[#FFE27A] text-surface-900',
  3: 'bg-[#F9A03F] text-surface-900',
  4: 'bg-danger-600 text-white',
  5: 'bg-[#6B2FA0] text-white',
}

// PAGASA's Tropical Cyclone Wind Signals, as revised on 23 March 2022:
// https://bagong.pagasa.dost.gov.ph/learning-tools/tropical-cyclone-wind-signal
const WIND_CAN = {
  1: 'signals.can1',
  2: 'signals.can2',
  3: 'signals.can3',
  4: 'signals.can4',
  5: 'signals.can5',
} as const satisfies Record<SignalLevel, MessageKey>

const SIGNALS = [
  { level: 1, wind: '39–61', hours: 36, threatKey: 'signals.threat1' },
  { level: 2, wind: '62–88', hours: 24, threatKey: 'signals.threat2' },
  { level: 3, wind: '89–117', hours: 18, threatKey: 'signals.threat3' },
  { level: 4, wind: '118–184', hours: 12, threatKey: 'signals.threat4' },
  { level: 5, wind: '185+', hours: 12, threatKey: 'signals.threat5' },
] as const

/** The signal's number in its colour, and what that wind can do. */
function SignalFacts({ level }: { level: SignalLevel }) {
  const { t } = useLanguage()
  return (
    <>
      <span
        aria-hidden="true"
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-2xl font-extrabold short:h-9 short:w-9 short:text-xl ${TILES[level]}`}
      >
        {level}
      </span>
      <span className="min-w-0 flex-1 text-[0.9375rem] leading-snug short:text-[0.8125rem]">
        <span className="block text-[0.8125rem] font-semibold short:sr-only">
          {t('signals.windCan', { level })}
        </span>
        <span className="block font-bold">{t(WIND_CAN[level])}</span>
      </span>
    </>
  )
}

/** Under Home's picture of the storm: what the picture shows, in words. */
export function SignalCaption({ level }: { level: SignalLevel }) {
  return (
    <Link
      to="/alerts"
      className="flex items-center gap-3 bg-surface-900 px-4 py-2.5 text-white no-underline short:py-1.5"
    >
      <SignalFacts level={level} />
      <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
    </Link>
  )
}

/** Beside an alert that names a wind signal, so nobody has to know the numbers. */
export function SignalNote({ alert }: { alert: Pick<AlertDoc, 'title' | 'body'> }) {
  const level = signalOf(alert)
  if (!level) return null
  return (
    <p className="m-0 mt-3 flex items-center gap-3 rounded-2xl bg-surface-900 p-3 text-left text-white">
      <SignalFacts level={level} />
    </p>
  )
}

function SignalRow({
  level,
  wind,
  hours,
  threatKey,
  isInEffect,
}: (typeof SIGNALS)[number] & { isInEffect: boolean }) {
  const { t } = useLanguage()
  return (
    <li
      aria-current={isInEffect ? 'true' : undefined}
      className={`overflow-hidden rounded-3xl border-solid text-surface-900 ${
        isInEffect ? 'border-[3px] border-surface-900' : 'border border-surface-200'
      }`}
    >
      <div className="relative isolate h-[180px] overflow-hidden">
        {/* Nearer than on Home, and without the landmark: this one is about the wind. */}
        <div className="absolute inset-0 origin-[46%_100%] scale-[1.14]">
          <TownScene sky={stormSky(level)} gifts={NO_GIFTS} hasLandmark={false} />
        </div>
        <span
          aria-hidden="true"
          className={`absolute left-3 top-3 flex h-12 w-12 items-center justify-center rounded-2xl font-display text-[1.75rem] font-extrabold ${TILES[level]}`}
        >
          {level}
        </span>
        {isInEffect ? (
          <span className="absolute right-3 top-3 rounded-full bg-white px-3 py-1 text-sm font-bold">
            {t('alerts.currentTitle')}
          </span>
        ) : null}
      </div>
      <div className="px-4 pb-4 pt-3 text-[0.9375rem] leading-snug">
        <h3 className="m-0 font-display text-xl font-extrabold leading-tight">
          {t('signals.name', { level })}
        </h3>
        <p className="m-0 mt-1 text-base font-semibold">{t(WIND_CAN[level])}</p>
        <p className="m-0 mt-1.5 text-surface-700">{t('signals.wind', { wind, hours })}</p>
        <p className="m-0 text-surface-700">{t(threatKey)}</p>
      </div>
    </li>
  )
}

/** What each typhoon signal means. Works with no signal, so it is always here. */
export function SignalGuide({ inEffect }: { inEffect: SignalLevel | null }) {
  const { t } = useLanguage()
  return (
    <section aria-labelledby="signal-guide-title" className="px-4 pt-7">
      <h2
        id="signal-guide-title"
        className="m-0 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900"
      >
        {t('signals.title')}
      </h2>
      <p className="m-0 mt-1.5 text-base leading-snug text-surface-900">{t('signals.windOnly')}</p>
      <ul className="m-0 mt-4 grid list-none grid-cols-1 gap-4 p-0">
        {SIGNALS.map((signal) => (
          <SignalRow key={signal.level} {...signal} isInEffect={signal.level === inEffect} />
        ))}
      </ul>
      <p className="m-0 mt-4 text-[0.8125rem] leading-snug text-surface-700">
        {t('signals.source')}
      </p>
    </section>
  )
}
