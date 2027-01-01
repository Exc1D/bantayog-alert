import { useNavigate } from 'react-router-dom'
import { Dices } from 'lucide-react'
import { Button } from '../components/ui'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { DRILL_IDS, DRILLS } from '../practice/drills'
import { PatchBadge } from '../practice/PatchBadge'
import { patchesOf } from '../practice/patches'
import { useMyRide } from './my-ride'
import { Ride } from './Ride'
import { RIDES, type RideId } from './rides'
import styles from './Station.module.css'

const NAMES = Object.entries(RIDES).map(([id, { name }]) => [id as RideId, name as Words] as const)

/** What is theirs in this app: the ride they see on every job, and the patches on it. */
export function Garage({ agency }: { agency: string | undefined }) {
  const [ride, pick] = useMyRide(agency)
  const navigate = useNavigate()
  const patches = patchesOf()
  return (
    <>
      <fieldset className={styles.rides}>
        <legend>{t('My ride')}</legend>
        {NAMES.map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === ride}
            onClick={() => {
              pick(id)
            }}
          >
            <Ride ride={id} />
            {t(name)}
          </button>
        ))}
      </fieldset>
      <h2>{t('My practice patches')}</h2>
      <ul className={styles.patches}>
        {DRILL_IDS.map((id) => (
          <li key={id}>
            <PatchBadge id={id} patch={patches[id]} />
            <span className={styles.hidden}>
              {t(DRILLS[id].title)}: {patches[id] ? t('Earned') : t('Not yet')}
            </span>
          </li>
        ))}
      </ul>
      <Button start icon={Dices} onClick={() => void navigate('/practice')}>
        {t('Practice a call')}
      </Button>
    </>
  )
}
