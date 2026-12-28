import { useEffect, useState } from 'react'
import { Play, Share2, Trash2, TriangleAlert } from 'lucide-react'
import { Button, Notice, Sheet, SteadyButton } from '../components/ui'
import { t } from '../lib/language'
import { clock } from '../lib/words'
import styles from '../screens/Page.module.css'
import { giveCopy } from './give-copy'
import { dropVideo, fileOf, KEEP_DAYS, useVideos, type Video } from './videos'
import cameraStyles from './Camera.module.css'

const day = (at: number) =>
  new Date(at).toLocaleDateString('en-PH', { day: 'numeric', month: 'long' })

/** "28 December, 3:41 PM. 12 min, 48 MB" */
function details({ at, ms, bytes }: Video): string {
  const seconds = Math.round(ms / 1000)
  const long = seconds < 60 ? `${String(seconds)} s` : `${String(Math.round(seconds / 60))} min`
  return `${day(at)}, ${clock(at)}. ${long}, ${String(Math.ceil(bytes / 1e6))} MB`
}

/** For the office to download later: a name that says what it is, and nobody's name. */
const nameOf = ({ at, mimeType }: Video) =>
  `bantayog-${new Date(at).toISOString().slice(0, 16).replace(/\D/g, '-')}.${mimeType.endsWith('mp4') ? 'mp4' : 'webm'}`

/** What the office saw live. It was never sent anywhere else, so only this phone has it. */
export function MyVideos({ uid }: { uid: string }) {
  const videos = useVideos(uid)
  const [openId, setOpenId] = useState<string | null>(null)
  const opened = videos.find(({ id }) => id === openId)
  if (videos.length === 0) return null
  return (
    <>
      <h2>{t('My videos')}</h2>
      <p className={styles.text}>
        {t(
          'What the office saw live. Only this phone has it. After {n} days it is deleted by itself.',
          { n: KEEP_DAYS },
        )}
      </p>
      <ul className={styles.list}>
        {videos.map((video) => (
          <li key={video.id} className={styles.item}>
            <strong>{video.what}</strong>
            <span className={styles.soft}>{details(video)}</span>
            <Button
              icon={Play}
              onClick={() => {
                setOpenId(video.id)
              }}
            >
              {t('Play')}
            </Button>
          </li>
        ))}
      </ul>
      {opened && (
        <OneVideo
          key={opened.id}
          video={opened}
          onClose={() => {
            setOpenId(null)
          }}
        />
      )}
    </>
  )
}

function useFile(video: Video) {
  const [file, setFile] = useState<{ blob: Blob; url: string }>()
  const [hasFailed, setHasFailed] = useState(false)
  useEffect(() => {
    let url = ''
    let isGone = false
    fileOf(video)
      .then((blob) => {
        if (isGone) return
        url = URL.createObjectURL(blob)
        setFile({ blob, url })
      })
      .catch((err: unknown) => {
        console.error('[videos] cannot open it', err)
        setHasFailed(true)
      })
    return () => {
      isGone = true
      URL.revokeObjectURL(url)
    }
  }, [video])
  return { file, hasFailed, setHasFailed }
}

function OneVideo({ video, onClose }: { video: Video; onClose: () => void }) {
  const { file, hasFailed, setHasFailed } = useFile(video)
  const [isDeleting, setIsDeleting] = useState(false)
  if (isDeleting) {
    return (
      <Sheet key="delete" title={t('Delete this video? Nobody else has it.')} onClose={onClose}>
        <SteadyButton
          look="danger"
          icon={Trash2}
          onClick={() => {
            dropVideo(video.id)
              .then(onClose)
              .catch((err: unknown) => {
                console.error('[videos] cannot delete it', err)
              })
          }}
        >
          {t('Yes, delete it')}
        </SteadyButton>
      </Sheet>
    )
  }
  return (
    <Sheet key="play" title={video.what} onClose={onClose}>
      {file && (
        // eslint-disable-next-line jsx-a11y/media-has-caption -- filmed at the scene, nobody wrote captions
        <video className={cameraStyles.play} src={file.url} controls playsInline autoPlay />
      )}
      {hasFailed && (
        <Notice tone="warn" icon={TriangleAlert} role="alert">
          {t('The copy could not be made. Try again.')}
        </Notice>
      )}
      <p className={styles.text}>
        {t('Give it only to your office. People you helped can be seen in it.')}
      </p>
      <SteadyButton
        icon={Share2}
        disabled={!file}
        onClick={() => {
          if (!file) return
          setHasFailed(false)
          giveCopy(file.blob, nameOf(video)).catch((err: unknown) => {
            console.error('[videos] no copy', err)
            setHasFailed(true)
          })
        }}
      >
        {t('Give a copy')}
      </SteadyButton>
      <SteadyButton
        icon={Trash2}
        onClick={() => {
          setIsDeleting(true)
        }}
      >
        {t('Delete')}
      </SteadyButton>
    </Sheet>
  )
}
