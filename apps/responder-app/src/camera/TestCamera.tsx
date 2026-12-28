import { useState } from 'react'
import { Camera, CameraOff, Check } from 'lucide-react'
import { Button, Notice } from '../components/ui'
import { t } from '../lib/language'
import { useCamera } from './Camera'
import { closeCamera, NOT_ALLOWED, openCamera } from './eye'

/** The phone asks once whether the app may use it. Better here than in the middle of a job. */
export function TestCamera() {
  const { job } = useCamera()
  const [works, setWorks] = useState<boolean>()
  // Then it is no test: the office may be looking.
  if (job) return null
  const test = () => {
    openCamera().then(
      (stream) => {
        closeCamera(stream)
        setWorks(true)
      },
      (err: unknown) => {
        console.warn('[camera] this phone does not give it', err)
        setWorks(false)
      },
    )
  }
  return (
    <>
      <Button icon={Camera} onClick={test}>
        {t('Test the camera')}
      </Button>
      {works !== undefined && (
        <Notice {...(works ? {} : { tone: 'warn' })} icon={works ? Check : CameraOff} role="status">
          {works ? t('The camera and the microphone work. It is off again now.') : t(NOT_ALLOWED)}
        </Notice>
      )}
    </>
  )
}
