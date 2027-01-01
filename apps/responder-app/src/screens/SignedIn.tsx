import { useEffect, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { CameraProvider } from '../camera/Camera'
import { PrivacyNoticeModal } from '../components/PrivacyNoticeModal'
import { isWorking } from '../data/job'
import { JobsProvider, useJobs } from '../data/Jobs'
import { takeAnswer } from '../data/lock-screen-answer'
import { ReachProvider } from '../data/Reach'
import { useResponderTelemetry } from '../hooks/useResponderTelemetry'
import { useTownHelp } from '../hooks/useTownHelp'
import { useTownNow } from '../hooks/useTownNow'
import { onAlertTap } from '../services/push-client'

export function SignedIn({ uid, children }: { uid: string; children: ReactNode }) {
  return (
    <JobsProvider uid={uid}>
      <ReachProvider uid={uid}>
        <SendPlace uid={uid} />
        <KeepTownHelp />
        <OpenFromAlert />
        <Notice uid={uid} />
        <CameraProvider>{children}</CameraProvider>
      </ReachProvider>
    </JobsProvider>
  )
}

/** While on a job, or in danger, the office sees where the team is. */
function SendPlace({ uid }: { uid: string }) {
  const { open, sos } = useJobs()
  const job = open.find(({ stage }) => isWorking(stage)) ?? sos[0]
  useResponderTelemetry(uid, job?.id)
  return null
}

/** From the start: out there the line may be gone when they look for where to bring people. */
function KeepTownHelp() {
  useTownHelp(useTownNow())
  return null
}

/** The privacy notice can wait. A call, or an SOS, cannot. */
function Notice({ uid }: { uid: string }) {
  const { open, ready } = useJobs()
  return ready && open.length === 0 ? <PrivacyNoticeModal uid={uid} /> : null
}

/** An alert was tapped, or answered on the lock screen. */
function OpenFromAlert() {
  const navigate = useNavigate()
  const { open, tell } = useJobs()

  useEffect(() => {
    const go = (path: string) => void navigate(path)
    const onMessage = ({ data }: MessageEvent<{ type?: string; path?: string }>) => {
      if (data.type === 'open' && data.path) go(data.path)
    }
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined
    worker?.addEventListener('message', onMessage)
    const stop = onAlertTap((id) => {
      go(`/dispatches/${encodeURIComponent(id)}`)
    })
    return () => {
      worker?.removeEventListener('message', onMessage)
      stop()
    }
  }, [navigate])

  const calls = open.filter(({ now }) => now === 'asked').map(({ id }) => id)
  const callIds = calls.join(' ')
  useEffect(() => {
    if (!callIds) return
    const check = () => {
      takeAnswer(callIds.split(' '))
        .then((id) => {
          if (!id) return
          tell(id, [{ kind: 'accept' }])
          void navigate(`/dispatches/${id}`)
        })
        .catch((err: unknown) => {
          console.error('[alert] could not read the answer', err)
        })
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => {
      document.removeEventListener('visibilitychange', check)
    }
  }, [callIds, tell, navigate])
  return null
}
