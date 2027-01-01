import { Navigation, Phone } from 'lucide-react'
import type { Shelter, ShelterState, TownNumber } from '@bantayog/shared-validators'
import { ButtonLink } from '../components/ui'
import { useNow } from '../hooks/useNow'
import { directionsUrl } from '../lib/directions'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { ago } from '../lib/words'
import styles from './Page.module.css'

const STATE: Record<ShelterState, Words> = {
  open: 'Open now',
  full: 'Full. Choose another one.',
  ready: 'Not open. Ask the office first.',
}

const wayTo = ({ name, barangay = '', landmark, location }: Shelter) =>
  directionsUrl({
    ...{ pin: location ? 'exact' : 'town', town: '', barangay },
    landmark: [name, landmark].filter(Boolean).join(', '),
    ...(location && { location }),
  })

/** Where to bring people, and whom else to call. */
export function TownHelp({ shelters, numbers }: { shelters: Shelter[]; numbers: TownNumber[] }) {
  const now = useNow()
  return (
    <>
      <h2>{t('Where to bring people')}</h2>
      {shelters.length === 0 && (
        <p className={styles.text}>{t('The office has listed no evacuation center here. Ask.')}</p>
      )}
      <ul className={styles.list}>
        {shelters.map((shelter) => {
          const { id, name, state, barangay, landmark, note, updatedAt } = shelter
          const url = wayTo(shelter)
          return (
            <li key={id} className={styles.item}>
              <strong>{name}</strong>
              <span className={styles.shelter} data-state={state}>
                {t(STATE[state])}
              </span>
              <span className={styles.text}>{[landmark, barangay].filter(Boolean).join(', ')}</span>
              {note && <span className={styles.text}>{note}</span>}
              <span className={styles.soft}>
                {t('The office said so {ago}', { ago: ago(updatedAt, now) })}
              </span>
              {url && state === 'open' && (
                <ButtonLink
                  look="call"
                  icon={Navigation}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${t('Show the way')}: ${name}`}
                >
                  {t('Show the way')}
                </ButtonLink>
              )}
            </li>
          )
        })}
      </ul>
      {numbers.length > 0 && <h2>{t('Numbers in your town')}</h2>}
      <div className={styles.list}>
        {numbers.map(({ id, name, phone }) => (
          <ButtonLink
            key={id}
            start
            look="call"
            icon={Phone}
            href={`tel:${phone.replace(/[^+\d]/g, '')}`}
          >
            {name}
          </ButtonLink>
        ))}
      </div>
    </>
  )
}
