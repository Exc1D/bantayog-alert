import { useState } from 'react'
import { Navigation, Phone } from 'lucide-react'
import {
  kmBetween,
  type Shelter,
  type ShelterState,
  type TownNumber,
} from '@bantayog/shared-validators'
import { ButtonLink } from '../components/ui'
import { goTo } from '../data/going-to'
import type { Place } from '../hooks/useMyPlace'
import { useNow } from '../hooks/useNow'
import type { TownHelp as Help } from '../hooks/useTownHelp'
import { wayTo } from '../lib/directions'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { townName } from '../lib/towns'
import { ago, distance } from '../lib/words'
import styles from './Page.module.css'

const STATE: Record<ShelterState, Words> = {
  open: 'Open now',
  full: 'Full. Choose another one.',
  ready: 'Not open. Ask the office first.',
}

/** After that nobody should drive there on the word of the office alone. */
const OLD_MS = 12 * 3_600_000

/** What is open moves up only when the page opens again: never under a thumb that comes down. */
function useSameOrder(shelters: Shelter[]): Shelter[] {
  const [order, setOrder] = useState(() => shelters.map(({ id }) => id))
  const added = shelters.map(({ id }) => id).filter((id) => !order.includes(id))
  if (added.length > 0) setOrder([...order, ...added])
  return [...shelters].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
}

interface Props {
  townId: string | undefined
  help: Help
  here: Place | null
}

/** Where to bring people, and whom else to call. */
export function TownHelp({ townId, help: { shelters, numbers, isKnown }, here }: Props) {
  const now = useNow()
  const sorted = useSameOrder(shelters)
  if (!townId || !isKnown) {
    return (
      <>
        <h2>{t('Where to bring people')}</h2>
        <p className={styles.text}>{t('Not loaded yet. Call the office.')}</p>
      </>
    )
  }
  const town = townName(townId)
  return (
    <>
      <h2>{t('Where to bring people in {town}', { town })}</h2>
      {shelters.length === 0 && (
        <p className={styles.text}>{t('The office has listed no evacuation center here. Ask.')}</p>
      )}
      <ul className={styles.list}>
        {sorted.map((shelter) => (
          <ShelterCard key={shelter.id} {...{ townId, shelter, here, now }} />
        ))}
      </ul>
      {numbers.length > 0 && <h2>{t('Numbers in {town}', { town })}</h2>}
      <div className={styles.list}>
        {numbers.map((number) => (
          <NumberLink key={number.id} {...number} />
        ))}
      </div>
    </>
  )
}

interface CardProps {
  townId: string
  shelter: Shelter
  here: Place | null
  now: number
}

/** How far it is, and how new the word of the office is. */
function factsOf({
  shelter: { state, location, updatedAt },
  here,
  now,
  isOld,
}: Omit<CardProps, 'townId'> & { isOld: boolean }): string[] {
  const facts: string[] = []
  if (here && location) {
    facts.push(`${t('{distance} from you', { distance: distance(kmBetween(here, location)) })}.`)
  }
  if (state === 'open' && !location) facts.push(t('Not on the map.'))
  if (!isOld) facts.push(t('The office said so {ago}', { ago: ago(updatedAt, now) }))
  return facts
}

function ShelterCard({ townId, shelter, here, now }: CardProps) {
  const { id, name, state, note, updatedAt } = shelter
  const isOpen = state === 'open'
  const isOld = isOpen && now - updatedAt > OLD_MS
  const url = isOpen && wayTo(shelter)
  return (
    <li className={styles.item} data-route={url ? '' : undefined}>
      <strong>{name}</strong>
      <span className={styles.shelter} data-state={isOld ? 'old' : state}>
        {isOld ? t('Was open {ago}. Call first.', { ago: ago(updatedAt, now) }) : t(STATE[state])}
      </span>
      <span className={styles.text}>
        {[shelter.landmark, shelter.barangay].filter(Boolean).join(', ')}
      </span>
      {note && <span className={styles.text}>{note}</span>}
      <span className={styles.soft}>{factsOf({ shelter, here, now, isOld }).join(' ')}</span>
      {url && (
        <ButtonLink
          look="call"
          icon={Navigation}
          href={url}
          target="_blank"
          rel="noreferrer"
          aria-label={`${t('Show the way')}: ${name}`}
          onOpen={() => {
            goTo({ townId, id, name })
          }}
        >
          {t('Route')}
        </ButtonLink>
      )}
    </li>
  )
}

/** The number is there to be read out on the radio. */
function NumberLink({ name, phone }: TownNumber) {
  return (
    <ButtonLink start look="call" icon={Phone} href={`tel:${phone.replace(/[^+\d]/g, '')}`}>
      {name}
      <span className={styles.number}>{phone}</span>
    </ButtonLink>
  )
}
