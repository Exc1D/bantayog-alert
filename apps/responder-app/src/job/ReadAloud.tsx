import { useEffect, useSyncExternalStore } from 'react'
import { Volume2 } from 'lucide-react'
import type { Job } from '../data/job'
import { roadWithNote, useRoadsOnTheWay } from '../hooks/useClosedRoads'
import { t } from '../lib/language'
import { canSpeak, onVoices, speak, stopSpeaking } from '../lib/speak'
import { dangerText, peopleText, PIN_DOUBT, placeName, typeName } from '../lib/words'
import styles from './Job.module.css'

/** What and where, in the order they need it. */
function jobAloud(job: Job, roads: string[]): string {
  const { people, landmark, pin } = job
  return [
    typeName(job.type),
    people && dangerText(people),
    people && peopleText(people),
    placeName(job),
    landmark && t('Near: {place}', { place: landmark }),
    pin !== 'exact' && t(PIN_DOUBT[pin]),
    ...roads,
  ]
    .filter(Boolean)
    .join('. ')
}

/** Eyes on the road. Not every phone has a voice for every language. */
export function ReadAloud({ job }: { job: Job }) {
  const isPossible = useSyncExternalStore(onVoices, canSpeak)
  useEffect(() => stopSpeaking, [])
  const roads = useRoadsOnTheWay(job)
  if (!isPossible) return null
  return (
    <button
      type="button"
      className={styles.aloud}
      aria-label={t('Read it to me')}
      onClick={() => {
        speak(
          jobAloud(
            job,
            roads.map((road) => roadWithNote(road, Date.now())),
          ),
        )
      }}
    >
      <Volume2 size={28} strokeWidth={2.4} aria-hidden="true" />
    </button>
  )
}
