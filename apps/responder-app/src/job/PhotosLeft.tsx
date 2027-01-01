import { Check, CloudOff, ImageOff, LoaderCircle } from 'lucide-react'
import { Button, Notice } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { dropPhoto, usePhotos } from '../data/photos'
import { forgetPhotoTold } from '../data/seen-jobs'
import { t } from '../lib/language'
import { A_PHOTO } from '../lib/words'

/** A photo takes a while. After this something is in the way. */
const SLOW_MS = 15_000

/** Photos that are still on this phone, and those that can never get there. */
export function PhotosLeft({ now }: { now: number }) {
  const { uid } = useJobs()
  const mine = usePhotos().filter((one) => one.uid === uid)
  const lost = mine.filter(({ state }) => state === 'lost')
  const going = mine.filter(({ state }) => state === 'ready')
  const slow = going.filter(({ at }) => now - at > SLOW_MS)
  return (
    <>
      {going.length > 0 && slow.length === 0 && (
        <Notice icon={LoaderCircle} role="status">
          {t('{what}: Sending…', { what: t(A_PHOTO) })}
        </Notice>
      )}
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
                forgetPhotoTold(uid, id)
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
