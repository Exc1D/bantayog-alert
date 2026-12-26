import { useLanguage } from '../hooks/useLanguage.js'

// PAGASA's Tropical Cyclone Wind Signals, as revised on 23 March 2022:
// https://bagong.pagasa.dost.gov.ph/learning-tools/tropical-cyclone-wind-signal
const SIGNALS = [
  { level: 1, wind: '39–61', hours: 36, threatKey: 'signals.threat1', tile: 'bg-[#8FD6F5]' },
  { level: 2, wind: '62–88', hours: 24, threatKey: 'signals.threat2', tile: 'bg-[#FFE27A]' },
  { level: 3, wind: '89–117', hours: 18, threatKey: 'signals.threat3', tile: 'bg-[#F9A03F]' },
  {
    level: 4,
    wind: '118–184',
    hours: 12,
    threatKey: 'signals.threat4',
    tile: 'bg-danger-600 text-white',
  },
  {
    level: 5,
    wind: '185+',
    hours: 12,
    threatKey: 'signals.threat5',
    tile: 'bg-[#6B2FA0] text-white',
  },
] as const

/** "Signal No. 3" in an alert's title. */
export function signalIn(title: string): number | null {
  const level = /signal\s*(?:no\.?|number|#)?\s*([1-5])\b/i.exec(title)?.[1]
  return level ? Number(level) : null
}

/** What each typhoon signal means. Works with no signal, so it is always here. */
export function SignalGuide({ inEffect }: { inEffect: number | null }) {
  const { t } = useLanguage()
  return (
    <section aria-labelledby="signal-guide-title" className="px-4 pt-7">
      <h2
        id="signal-guide-title"
        className="m-0 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900"
      >
        {t('signals.title')}
      </h2>
      <ul className="m-0 mt-3 grid list-none grid-cols-1 gap-3 p-0">
        {SIGNALS.map(({ level, wind, hours, threatKey, tile }) => (
          <li
            key={level}
            aria-current={level === inEffect ? 'true' : undefined}
            className={`flex items-center gap-3 rounded-3xl text-surface-900 ${
              level === inEffect ? '-mx-2 border-[3px] border-solid border-surface-900 p-2' : ''
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl font-display text-[1.75rem] font-extrabold ${tile}`}
            >
              {level}
            </span>
            <span className="min-w-0 text-[0.9375rem] leading-snug">
              <span className="sr-only">{t('signals.name', { level })}: </span>
              {level === inEffect ? (
                <span className="mb-0.5 inline-block rounded-full bg-surface-900 px-2.5 py-0.5 text-[0.8125rem] font-bold text-white">
                  {t('alerts.currentTitle')}
                </span>
              ) : null}
              <span className="block font-bold">{t(threatKey)}</span>
              <span className="block text-surface-700">{t('signals.wind', { wind, hours })}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="m-0 mt-3 text-[0.8125rem] text-surface-700">{t('signals.source')}</p>
    </section>
  )
}
