import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Siren } from 'lucide-react'
import { Button, Sheet, SteadyButton } from '../components/ui'
import { useJobs } from '../data/Jobs'
import type { Job } from '../data/job'
import { t } from '../lib/language'
import styles from './Job.module.css'

const HOLD_MS = 1_500

/** The same button wherever a team can be in danger, also after its job is over. */
export function SosButton({ job }: { job: Job }) {
  const navigate = useNavigate()
  const { callForHelp } = useJobs()
  return (
    <HoldButton
      onSos={() => {
        callForHelp(job)
        void navigate(`/dispatches/${job.id}/sos`)
      }}
    />
  )
}

/**
 * Held, so that a pocket cannot call for help. A wet finger slides: that does not
 * stop it. Whatever does stop it asks, so that no try ends in silence.
 */
function HoldButton({ onSos }: { onSos: () => void }) {
  const [isHeld, setIsHeld] = useState(false)
  const [isAsking, setIsAsking] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const isDown = useRef(false)

  function stop() {
    if (!isDown.current) return
    isDown.current = false
    clearTimeout(timer.current)
    setIsHeld(false)
    setIsAsking(true)
  }
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )

  return (
    <>
      <Button
        look="danger"
        icon={Siren}
        className={`${styles.hold ?? ''} ${isHeld ? (styles.holding ?? '') : ''}`}
        aria-label={t('SOS: I am in danger. Hold to send')}
        onContextMenu={(event) => {
          event.preventDefault()
        }}
        onPointerDown={({ currentTarget, pointerId }) => {
          try {
            // The finger belongs to this button until it is lifted, wherever it goes.
            currentTarget.setPointerCapture(pointerId)
          } catch (err) {
            console.warn('[sos] cannot follow the finger', err)
          }
          isDown.current = true
          setIsHeld(true)
          timer.current = setTimeout(() => {
            isDown.current = false
            setIsHeld(false)
            onSos()
          }, HOLD_MS)
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onClick={({ detail }) => {
          // From a keyboard or a screen reader, which cannot hold.
          if (detail === 0) setIsAsking(true)
        }}
      >
        <span className={styles.fill} aria-hidden="true" />
        <span className={styles.above}>{isHeld ? t('Keep holding') : t('Hold for SOS')}</span>
      </Button>
      {isAsking && (
        <Sheet
          title={t('Are you in danger?')}
          onClose={() => {
            setIsAsking(false)
          }}
        >
          <SteadyButton
            look="danger"
            icon={Siren}
            onClick={() => {
              setIsAsking(false)
              onSos()
            }}
          >
            {t('Yes, send SOS')}
          </SteadyButton>
        </Sheet>
      )}
    </>
  )
}
