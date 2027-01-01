import { skyForHour } from '@bantayog/shared-ui/sky'
import { useLanguage } from '../../hooks/useLanguage.js'
import { MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'
import { Bantay } from '@bantayog/shared-ui/bantay'
import { DailyQuestionCard, useDailyQuestion } from '../HomeTab/DailyQuestionCard.js'
import { earnedGifts } from '../HomeTab/daily-questions.js'
import { TownScene } from '../HomeTab/TownScene.js'
import { TOWN_VIEWS } from '@bantayog/shared-ui/town-views'

/** The post of a calm day: the town's own view at this hour, and one question to answer. */
export function TownToday({ townId, now }: { townId: string; now: number }) {
  const { language, t } = useLanguage()
  const daily = useDailyQuestion(now)
  const place = MUNICIPALITY_LABELS[townId] ?? ''
  const landmark = TOWN_VIEWS[townId]?.name[language]
  const sky = skyForHour(new Date(now).getHours())
  return (
    <>
      <article className="bg-white">
        <div className="px-4 py-3">
          <h2 className="m-0 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900">
            {t('feed.today', { place })}
          </h2>
          {landmark ? (
            <p className="m-0 mt-0.5 text-[0.9375rem] leading-snug text-surface-700">{landmark}</p>
          ) : null}
        </div>
        <div aria-hidden="true" className="relative isolate h-[260px] overflow-hidden">
          <div className="absolute inset-0 -z-10">
            <TownScene sky={sky} gifts={earnedGifts(daily.paws)} />
          </div>
          <Bantay
            mood="happy"
            sky={sky}
            className="absolute bottom-0 right-4 block h-[132px] w-auto"
          />
        </div>
      </article>
      <div className="bg-white px-4 py-4">
        <DailyQuestionCard daily={daily} />
      </div>
    </>
  )
}
