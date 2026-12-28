import { useEffect, useRef, useState } from 'react'
import { Siren } from 'lucide-react'
import { Button, Sheet } from '../components/ui'
import { t } from '../lib/language'
import styles from './Job.module.css'

const HOLD_MS = 1_500

/** Held, so that a pocket cannot call for help. A short tap says what to do. */
export function SosButton({ onSos }: { onSos: () => void }) {
  const [isHeld, setIsHeld] = useState(false)
  const [isAsking, setIsAsking] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const wasSent = useRef(false)

  function stop() {
    clearTimeout(timer.current)
    setIsHeld(false)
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
        onPointerDown={() => {
          wasSent.current = false
          setIsHeld(true)
          timer.current = setTimeout(() => {
            wasSent.current = true
            setIsHeld(false)
            onSos()
          }, HOLD_MS)
        }}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onClick={() => {
          // Too short, or from a keyboard or a screen reader, which cannot hold.
          if (!wasSent.current) setIsAsking(true)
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
          <Button
            look="danger"
            icon={Siren}
            onClick={() => {
              setIsAsking(false)
              onSos()
            }}
          >
            {t('Yes, send SOS')}
          </Button>
        </Sheet>
      )}
    </>
  )
}
