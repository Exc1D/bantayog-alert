import { SIGNAL_LEVELS, stormSky, type SignalLevel } from '@bantayog/shared-ui/sky'
import { useState } from 'react'
import type { AlertDoc } from '@bantayog/shared-types'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../hooks/useLanguage.js'
import type { WindNote } from '../lib/town-card.js'
import { signalOf } from '../lib/wind-signal.js'
import type { MessageKey } from '../utils/translations.js'
import { Bantay } from '@bantayog/shared-ui/bantay'
import type { TownGift } from './HomeTab/daily-questions.js'
import { TownScene } from './HomeTab/TownScene.js'

const NO_GIFTS: readonly TownGift[] = []

interface Signal {
  color: string
  ink: string
  canKey: MessageKey
  doKey: MessageKey
  wind: string
  hours: number
  threatKey: MessageKey
}

const INK = '#25292A'

// Speeds, hours and threat levels: PAGASA's Tropical Cyclone Wind Signals, as
// revised on 23 March 2022:
// https://bagong.pagasa.dost.gov.ph/learning-tools/tropical-cyclone-wind-signal
// What the wind can do: the Beaufort forces PAGASA gives for each signal.
const SIGNALS: Record<SignalLevel, Signal> = {
  1: {
    color: '#8FD6F5',
    ink: INK,
    canKey: 'signals.can1',
    doKey: 'signals.do1',
    wind: '39–61',
    hours: 36,
    threatKey: 'signals.threat1',
  },
  2: {
    color: '#FFE27A',
    ink: INK,
    canKey: 'signals.can2',
    doKey: 'signals.do2',
    wind: '62–88',
    hours: 24,
    threatKey: 'signals.threat2',
  },
  3: {
    color: '#F9A03F',
    ink: INK,
    canKey: 'signals.can3',
    doKey: 'signals.do3',
    wind: '89–117',
    hours: 18,
    threatKey: 'signals.threat3',
  },
  4: {
    color: '#C21F1F',
    ink: '#FFFFFF',
    canKey: 'signals.can4',
    doKey: 'signals.do4',
    wind: '118–184',
    hours: 12,
    threatKey: 'signals.threat4',
  },
  5: {
    color: '#7A36B5',
    ink: '#FFFFFF',
    canKey: 'signals.can5',
    doKey: 'signals.do5',
    wind: '185+',
    hours: 12,
    threatKey: 'signals.threat5',
  },
}

type Translate = ReturnType<typeof useLanguage>['t']

/** The same words for the picture that people send to family. */
export function windNote(level: SignalLevel, t: Translate): WindNote {
  const { color, ink, canKey, doKey } = SIGNALS[level]
  return {
    level,
    color,
    ink,
    title: t('signals.windCan', { level }),
    text: t(canKey),
    advice: t(doKey),
  }
}

/** The signal's number in its colour, what that wind can do, and what to do about it. */
function SignalFacts({ level }: { level: SignalLevel }) {
  const { t } = useLanguage()
  const { color, ink, canKey, doKey } = SIGNALS[level]
  return (
    <>
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-2xl font-extrabold short:h-9 short:w-9 short:text-xl"
        style={{ backgroundColor: color, color: ink }}
      >
        {level}
      </span>
      <span className="min-w-0 flex-1 text-[0.9375rem] leading-snug short:text-[0.8125rem]">
        <span className="block text-[0.8125rem] font-semibold short:sr-only">
          {t('signals.windCan', { level })}
        </span>
        <span className="block font-bold">{t(canKey)}</span>
        <span className="mt-0.5 block font-bold text-[#FFD54A]">{t(doKey)}</span>
      </span>
    </>
  )
}

/** Under Home's picture of the storm: what the picture shows, in words. */
export function SignalCaption({ level }: { level: SignalLevel }) {
  const { t } = useLanguage()
  return (
    <Link
      to="/alerts"
      className="flex items-center gap-3 bg-surface-900 px-4 py-2.5 text-white no-underline short:py-1.5"
    >
      <SignalFacts level={level} />
      <span className="sr-only">{t('home.now.viewAlert')}</span>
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

/** Five big numbers to tap, or to slide a finger across. */
function SignalSlider({
  level,
  onChange,
}: {
  level: SignalLevel
  onChange: (level: SignalLevel) => void
}) {
  const { t } = useLanguage()
  return (
    <div className="relative mt-3 rounded-2xl outline-offset-4 outline-surface-900 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px]">
      <div aria-hidden="true" className="grid grid-cols-5 items-center gap-1.5">
        {SIGNAL_LEVELS.map((each) => (
          <span
            key={each}
            className={`flex items-center justify-center rounded-2xl font-display text-[1.75rem] font-extrabold ${
              each === level ? 'h-14 shadow-[0_0_0_2px_#fff,0_0_0_5px_#25292A]' : 'h-11'
            }`}
            style={{ backgroundColor: SIGNALS[each].color, color: SIGNALS[each].ink }}
          >
            {each}
          </span>
        ))}
      </div>
      <input
        type="range"
        min={1}
        max={5}
        step={1}
        value={level}
        aria-label={t('signals.slider')}
        aria-valuetext={t('signals.name', { level })}
        onChange={(event) => {
          const next = SIGNAL_LEVELS.find((each) => String(each) === event.target.value)
          if (next) onChange(next)
        }}
        className="signal-slider absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  )
}

/** The person's own town under each signal's wind. Works with no internet, so it is always here. */
export function SignalGuide({ inEffect }: { inEffect: SignalLevel | null }) {
  const { t } = useLanguage()
  const [picked, setPicked] = useState<SignalLevel | null>(null)
  const level = picked ?? inEffect ?? 1
  const { canKey, doKey, threatKey, wind, hours } = SIGNALS[level]
  const sky = stormSky(level)
  return (
    <section aria-labelledby="signal-guide-title" className="px-4 pt-7 text-surface-900">
      <h2
        id="signal-guide-title"
        className="m-0 font-display text-[1.375rem] font-extrabold leading-tight"
      >
        {t('signals.title')}
      </h2>
      <p className="m-0 mt-1 text-base leading-snug">{t('signals.slide')}</p>
      <SignalSlider level={level} onChange={setPicked} />
      <div
        data-calm="false"
        className="relative isolate mt-4 flex h-[250px] items-end justify-end overflow-hidden rounded-t-3xl pr-3"
      >
        <div className="absolute inset-0 -z-10">
          <TownScene sky={sky} gifts={NO_GIFTS} showsDamage />
        </div>
        <Bantay
          mood={level === 1 ? 'alert' : 'alarm'}
          sky={sky}
          className="block h-[136px] w-auto large:hidden"
        />
        <span className="absolute right-3 top-3 rounded-full bg-white px-3 py-1 text-sm font-bold">
          {t(level === inEffect ? 'alerts.currentTitle' : 'signals.example')}
        </span>
      </div>
      <div
        aria-live="polite"
        className="rounded-b-3xl bg-surface-900 px-4 pb-4 pt-3 text-base leading-snug text-white"
      >
        <h3 className="m-0 font-display text-xl font-extrabold leading-tight">
          {t('signals.windCan', { level })}
        </h3>
        <p className="m-0 mt-1 font-semibold">{t(canKey)}</p>
        <p className="m-0 mt-1 font-bold text-[#FFD54A]">{t(doKey)}</p>
        <p className="m-0 mt-2.5 text-[0.9375rem]">{t('signals.wind', { wind, hours })}</p>
        <p className="m-0 text-[0.9375rem]">{t(threatKey)}</p>
      </div>
      <p className="m-0 mt-3 text-base leading-snug">{t('signals.windOnly')}</p>
      <p className="m-0 mt-2 text-[0.8125rem] leading-snug text-surface-700">
        {t('signals.source')}
      </p>
    </section>
  )
}
