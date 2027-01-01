import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, HeartHandshake, Lock, Phone, Wind } from 'lucide-react'
import { Bantay } from '@bantayog/shared-ui/bantay'
import { Button, ButtonLink, Notice } from '../components/ui'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { Frame } from './Frame'
import styles from './Page.module.css'

/** In for 4 seconds and out for 6: the long way out is what calms. */
const IN_MS = 4_000
const OUT_MS = 6_000
const ROUNDS = 6

/** The crisis line of the National Center for Mental Health, one number for each network. */
const SOMEBODY: { name: string; phone: string }[] = [
  { name: 'Smart, TNT', phone: '09190571553' },
  { name: 'Globe, TM', phone: '09178998727' },
]

/**
 * After a hard job. Nothing here is counted, sent or asked: pushing people to tell it
 * all again right away does not help them, so this only offers. A call still comes first.
 */
export function AfterPage() {
  const navigate = useNavigate()
  return (
    <Frame>
      <h1>{t('Was that a hard one?')}</h1>
      <Breathe />
      <p className={styles.text}>
        {t(
          'Shaking, no sleep, seeing it again: this happens to many who help others. It is not weakness.',
        )}
      </p>
      <Notice icon={HeartHandshake}>
        {t('Drink water, eat, rest. Stay near somebody you trust. You do not have to tell it.')}
      </Notice>
      <h2>{t('Talk to somebody trained')}</h2>
      <p className={styles.text}>
        {t('The national crisis line, day and night. Also when it does not go away.')}
      </p>
      {SOMEBODY.map(({ name, phone }) => (
        <ButtonLink key={phone} start look="call" icon={Phone} href={`tel:${phone}`}>
          {t('Call from {network}', { network: name })}
        </ButtonLink>
      ))}
      <p className={`${styles.soft ?? ''} ${styles.onlyHere ?? ''}`}>
        <Lock size={20} aria-hidden="true" />
        {t('Nobody at the office sees that you opened this page.')}
      </p>
      <Button icon={ArrowLeft} onClick={() => void navigate('/')}>
        {t('Go back')}
      </Button>
    </Frame>
  )
}

/** Even steps are in, odd ones are out. */
function useBreath() {
  const [step, setStep] = useState<number | null>(null)
  useEffect(() => {
    if (step === null || step >= ROUNDS * 2) return
    const next = setTimeout(
      () => {
        setStep(step + 1)
      },
      step % 2 === 0 ? IN_MS : OUT_MS,
    )
    return () => {
      clearTimeout(next)
    }
  }, [step])
  return {
    step,
    start: () => {
      setStep(0)
    },
  }
}

function wordsFor(step: number | null): Words {
  if (step === null) return 'One minute, with Bantay'
  if (step >= ROUNDS * 2) return 'Good. Again, if you like.'
  return step % 2 === 0 ? 'Breathe in' : 'Breathe out, slowly'
}

function Breathe() {
  const { step, start } = useBreath()
  const isRunning = step !== null && step < ROUNDS * 2
  const way = isRunning ? (step % 2 === 0 ? 'in' : 'out') : 'rest'
  return (
    <div className={styles.breathe}>
      <div className={styles.lungs} data-way={way} aria-hidden="true">
        <Bantay mood="alert" className={styles.breather ?? ''} />
      </div>
      <p role="status">{t(wordsFor(step))}</p>
      {!isRunning && (
        <Button icon={Wind} onClick={start}>
          {t('Breathe with me')}
        </Button>
      )}
    </div>
  )
}
