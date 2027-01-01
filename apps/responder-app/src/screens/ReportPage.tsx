import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, LoaderCircle, MapPin, Send } from 'lucide-react'
import { PhotoButton } from '../components/PhotoButton'
import { StatusBar } from '../components/StatusBar'
import { Button, Notice } from '../components/ui'
import { useJobs, useRunningJob } from '../data/Jobs'
import { NO_JOB } from '../data/outbox'
import { dropPhoto, keepPhoto, releasePhoto, usePhotos } from '../data/photos'
import { SosButton } from '../job/SosButton'
import { PhotosLeft } from '../job/PhotosLeft'
import { useNow } from '../hooks/useNow'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { forgetDraft, readDraft, saveDraft } from '../lib/draft'
import { englishType, typeName } from '../lib/words'
import styles from './Page.module.css'

const KINDS = [
  ...['flood', 'fire', 'accident', 'medical', 'landslide'],
  ...['structural', 'storm_surge', 'security', 'other'],
]
const HOW_BAD = {
  high: 'People are in danger',
  medium: 'It can get worse',
  low: 'Not urgent',
} satisfies Record<string, Words>
type HowBad = keyof typeof HOW_BAD

type Here = { lat: number; lng: number } | 'looking' | 'failed'

function useHere(): [here: Here, again: () => void] {
  const [here, setHere] = useState<Here>('looking')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const found = ({ coords }: GeolocationPosition) => {
      setHere({ lat: coords.latitude, lng: coords.longitude })
    }
    // What the phone knows already is good enough to start with.
    navigator.geolocation.getCurrentPosition(found, () => undefined, {
      ...{ enableHighAccuracy: false, maximumAge: 300_000, timeout: 5_000 },
    })
    const watch = navigator.geolocation.watchPosition(
      found,
      (err) => {
        console.warn('[report] no place', err.message)
        setHere((before) => (typeof before === 'object' ? before : 'failed'))
      },
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 },
    )
    return () => {
      navigator.geolocation.clearWatch(watch)
    }
  }, [attempt])
  return [
    here,
    () => {
      setHere('looking')
      setAttempt((n) => n + 1)
    },
  ]
}

/** Two taps and "Send". Words and a photo only if there is time. */
export function ReportPage() {
  const navigate = useNavigate()
  const { uid, tell } = useJobs()
  const running = useRunningJob()
  const [here, findAgain] = useHere()
  // A call can take the screen in the middle of this. What was tapped stays.
  const [{ kind, severity, text, photoUploadId }, setDraft] = useState(readDraft)
  const change = (more: Partial<ReturnType<typeof readDraft>>) => {
    const next = { kind, severity, text, photoUploadId, ...more }
    saveDraft(next)
    setDraft(next)
  }
  const bad = Object.keys(HOW_BAD).find((key): key is HowBad => key === severity)
  const [isDone, setIsDone] = useState(false)
  const choosePhoto = (file: File) => {
    if (photoUploadId) dropPhoto(photoUploadId)
    change({ photoUploadId: keepPhoto(uid, file, 'draft') })
  }

  function send() {
    if (!kind || !bad || typeof here !== 'object') return
    const seen = {
      ...{ reportType: kind, severity, publicLocation: here },
      // The office reads English.
      description: text.trim() || `${englishType(kind)}. ${HOW_BAD[bad]}.`,
      ...(photoUploadId && { photoUploadId }),
    }
    tell(NO_JOB, [{ kind: 'report', seen }])
    forgetDraft()
    if (photoUploadId) releasePhoto(photoUploadId)
    setIsDone(true)
  }

  if (isDone) {
    return <Done photoId={photoUploadId} onBack={() => void navigate('/', { replace: true })} />
  }
  const missing = !kind ? t('Tap what it is') : !bad ? t('Tap how bad it is') : null
  return (
    <div className={styles.app}>
      <StatusBar />
      <main className={styles.page}>
        <h1>{t('What do you see?')}</h1>
        <fieldset className={styles.grid} aria-label={t('What it is')}>
          {KINDS.map((one) => (
            <Button
              key={one}
              aria-pressed={kind === one}
              onClick={() => {
                change({ kind: one })
              }}
            >
              {one === 'other' ? t('Something else') : typeName(one)}
            </Button>
          ))}
        </fieldset>
        <fieldset className={styles.grid}>
          <legend>{t('How bad is it?')}</legend>
          {Object.entries(HOW_BAD).map(([key, words]) => (
            <Button
              key={key}
              aria-pressed={severity === key}
              onClick={() => {
                change({ severity: key })
              }}
            >
              {t(words)}
            </Button>
          ))}
        </fieldset>
        <label className={styles.field}>
          {t('More, if you have time')}
          <textarea
            rows={3}
            maxLength={2000}
            value={text}
            onChange={(event) => {
              change({ text: event.target.value })
            }}
          />
        </label>
        <PhotoButton onPhoto={choosePhoto}>
          {photoUploadId ? t('Photo added. Tap to change') : t('Add a photo')}
        </PhotoButton>
      </main>
      <div className={styles.foot}>
        <PlaceLine here={here} onAgain={findAgain} />
        <Button
          look="go"
          icon={Send}
          disabled={missing !== null || typeof here !== 'object'}
          onClick={send}
        >
          {missing ?? t('Send to the office')}
        </Button>
        <div className={running && styles.beside}>
          <Button
            look="quiet"
            icon={ArrowLeft}
            onClick={() => {
              forgetDraft()
              if (photoUploadId) dropPhoto(photoUploadId)
              void navigate(-1)
            }}
          >
            {t('Go back')}
          </Button>
          {running && <SosButton job={running} />}
        </div>
      </div>
    </div>
  )
}

function PlaceLine({ here, onAgain }: { here: Here; onAgain: () => void }) {
  if (here === 'failed') {
    return (
      <Notice tone="warn" icon={MapPin} role="alert">
        {t('This phone does not know where you are. Turn on location, or call the office.')}
        <Button onClick={onAgain}>{t('Try again')}</Button>
      </Notice>
    )
  }
  return (
    <p className={styles.soft} role="status">
      {here === 'looking'
        ? t('Finding where you are…')
        : t('It is sent with the place where you are.')}
    </p>
  )
}

interface DoneProps {
  photoId: string | undefined
  onBack: () => void
}

function Done({ photoId, onBack }: DoneProps) {
  const { loose } = useJobs()
  const now = useNow(1_000)
  const photo = usePhotos().find(({ id }) => id === photoId)
  const isWaiting = loose.some(({ update }) => update.kind === 'report')
  return (
    <div className={styles.app}>
      <StatusBar />
      <main className={styles.page}>
        <h1 role="status">{isWaiting ? t('Saved. Sending…') : t('The office has it')}</h1>
        <p className={styles.text}>
          {isWaiting
            ? t('It sends by itself, also when the signal comes back later.')
            : t('They see it as a report from a responder.')}
        </p>
        {photo?.state === 'ready' && (
          <Notice icon={LoaderCircle} role="status">
            {t('The photo is on its way. You can go on.')}
          </Notice>
        )}
        {photoId && !photo && (
          <Notice tone="good" icon={Check} role="status">
            {t('The photo is there too.')}
          </Notice>
        )}
        <PhotosLeft now={now} />
      </main>
      <div className={styles.foot}>
        <Button look="go" icon={ArrowLeft} onClick={onBack}>
          {t('Back')}
        </Button>
      </div>
    </div>
  )
}
