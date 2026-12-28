import { Check, CloudOff, ImageOff } from 'lucide-react'
import { Button, Notice } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { dropPhoto, usePhotos } from '../data/photos'
import { t } from '../lib/language'

/** A photo takes a while. Only what takes longer than that is worth a word. */
const SLOW_MS = 15_000

/** Photos that are still on this phone, and those that can never get there. */
export function PhotosLeft({ now }: { now: number }) {
  const { uid } = useJobs()
  const mine = usePhotos().filter((one) => one.uid === uid)
  const lost = mine.filter(({ state }) => state === 'lost')
  const slow = mine.filter(({ state, at }) => state === 'ready' && now - at > SLOW_MS)
  return (
    <>
      {slow.length > 0 && (
        <Notice tone="warn" icon={CloudOff} role="status">
          {slow.length === 1
            ? t('A photo is not sent yet. It goes by itself.')
            : t('{count} photos are not sent yet. They go by themselves.', { count: slow.length })}
        </Notice>
      )}
      {lost.length > 0 && (
        <Notice tone="risk" icon={ImageOff} role="alert">
          {t('A photo did not get to the office. Take it again if it matters.')}
          <Button
            icon={Check}
            onClick={() => {
              lost.forEach(({ id }) => {
                dropPhoto(id)
              })
            }}
          >
            {t('OK')}
          </Button>
        </Notice>
      )}
    </>
  )
}
