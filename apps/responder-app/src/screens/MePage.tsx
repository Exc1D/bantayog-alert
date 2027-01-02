import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BellOff, BellRing, CloudOff, LogOut, Wind } from 'lucide-react'
import { canShow } from '../camera/Camera'
import { TestCamera } from '../camera/TestCamera'
import { MyVideos } from '../camera/MyVideos'
import { LanguageButton } from '../components/LanguageButton'
import { Button, Notice, Sheet } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { usePhotos } from '../data/photos'
import { useReach } from '../data/Reach'
import { leave } from '../data/sign-out'
import { useMe } from '../data/useMe'
import { usePastJobs } from '../hooks/usePastJobs'
import { ring } from '../lib/alarm'
import { t } from '../lib/language'
import { placeName, skillName, stageName, typeName } from '../lib/words'
import { Garage } from '../station/Garage'
import { Frame } from './Frame'
import styles from './Page.module.css'

export function MePage({ uid }: { uid: string }) {
  const { me } = useMe(uid)
  const { open, sos } = useJobs()
  const navigate = useNavigate()
  // On a job, or in danger, this page is for the sound, the language and the way out.
  const isBusy = sos.length > 0 || open.length > 0
  return (
    <Frame>
      <h1>{me?.name ?? t('Me')}</h1>
      {me && (
        <p className={styles.text}>
          {[me.agency.toUpperCase(), me.station, ...me.skills.map(skillName)]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <TestSound />
      {!isBusy && (
        <>
          <Garage agency={me?.agency} />
          <Button icon={Wind} onClick={() => void navigate('/after')}>
            {t('After a hard job')}
          </Button>
        </>
      )}
      <LanguageButton />
      <MyVideos uid={uid} />
      <PastJobs uid={uid} />
      <SignOut uid={uid} />
    </Frame>
  )
}

/** Better to find out now than during a call. */
function TestSound() {
  const { state } = useReach()
  const [wasTested, setWasTested] = useState(false)
  function test() {
    ring(2)
    setWasTested(true)
    if (state !== 'yes') return
    navigator.serviceWorker.ready
      .then((worker) =>
        worker.showNotification(t('This is a test'), {
          ...{ body: t('A call from the office looks like this.'), tag: 'test' },
          icon: '/icons/icon-192.png',
        }),
      )
      .catch((err: unknown) => {
        console.error('[test] no alert', err)
      })
  }
  return (
    <>
      <Button icon={BellRing} onClick={test}>
        {t('Test the sound')}
      </Button>
      {canShow() && <TestCamera />}
      {wasTested && (
        <Notice {...(state === 'yes' ? {} : { tone: 'warn' })} icon={BellRing} role="status">
          {state === 'yes'
            ? t(
                'Did you hear it? If not, turn up the volume and switch off silent mode. This app cannot ring through silent mode.',
              )
            : t(
                'That was only the sound of the open app. When it is closed, this phone will not ring. Turn on alerts on the first page.',
              )}
        </Notice>
      )}
    </>
  )
}

function PastJobs({ uid }: { uid: string }) {
  const { jobs, state } = usePastJobs(uid)
  return (
    <>
      <h2>{t('My past jobs')}</h2>
      {state === 'failed' && (
        <Notice tone="warn" icon={CloudOff}>
          {t('They could not be loaded.')}
        </Notice>
      )}
      {jobs.length === 0 && state !== 'failed' && (
        <p className={styles.text}>{state === 'loading' ? t('Loading…') : t('None yet.')}</p>
      )}
      <ul className={styles.list}>
        {jobs.map((job) => (
          <li key={job.id} className={styles.item}>
            <strong>{typeName(job.type)}</strong>
            <span className={styles.text}>{placeName(job)}</span>
            <span className={styles.soft}>
              {stageName(job.stage)},{' '}
              {new Date(job.sentAt).toLocaleDateString('en-PH', { day: 'numeric', month: 'long' })}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

function SignOut({ uid }: { uid: string }) {
  const navigate = useNavigate()
  const { open, loose } = useJobs()
  const [isAsking, setIsAsking] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)
  const unsent = [...open.flatMap(({ waiting }) => waiting), ...loose].length
  const photos = usePhotos().filter((one) => one.uid === uid && one.state === 'ready').length
  return (
    <>
      <Button
        look="quiet"
        icon={LogOut}
        onClick={() => {
          setIsAsking(true)
        }}
      >
        {t('Sign out')}
      </Button>
      {isAsking && (
        <Sheet
          title={t('Sign out of this phone?')}
          onClose={() => {
            setIsAsking(false)
          }}
        >
          <Notice tone="warn" icon={unsent + photos > 0 ? CloudOff : BellOff}>
            {unsent > 0
              ? t(
                  'Some of your updates have not reached the office. They stay here until you sign in again.',
                )
              : photos > 0
                ? t('A photo has not reached the office. It stays here until you sign in again.')
                : t('The office cannot call you on this phone after that.')}
          </Notice>
          <Button
            look="danger"
            icon={LogOut}
            disabled={isLeaving}
            onClick={() => {
              setIsLeaving(true)
              leave(uid)
                .then(() => navigate('/login', { replace: true }))
                .catch((err: unknown) => {
                  console.error('[me] could not sign out', err)
                  setIsLeaving(false)
                })
            }}
          >
            {isLeaving ? t('Signing out…') : t('Sign out')}
          </Button>
        </Sheet>
      )}
    </>
  )
}
