import { useEffect } from 'react'
import { Check, Navigation, Phone } from 'lucide-react'
import { kmBetween, type Shelter } from '@bantayog/shared-validators'
import { ButtonLink, SteadyButton } from '../components/ui'
import { goTo, isOldWord, useGoingTo } from '../data/going-to'
import { useNow } from '../hooks/useNow'
import { useOffice } from '../hooks/useOffice'
import { useTownHelp } from '../hooks/useTownHelp'
import { keepBeeping } from '../lib/alarm'
import { wayTo } from '../lib/directions'
import { t, translated } from '../lib/language'
import { ago } from '../lib/words'
import styles from './Job.module.css'

/** The open one nearest to where they are going anyway. What was said today comes first. */
function nextOpen(
  shelters: Shelter[],
  closed: Shelter | undefined,
  now: number,
): Shelter | undefined {
  const far = ({ location }: Shelter) =>
    location && closed?.location ? kmBetween(location, closed.location) : Infinity
  const open = shelters.filter(({ state }) => state === 'open')
  const fresh = open.filter((one) => !isOldWord(one, now))
  const nearest = (best: Shelter, one: Shelter) => (far(best) <= far(one) ? best : one)
  const [first, ...more] = fresh.length > 0 ? fresh : open
  return first && more.reduce(nearest, first)
}

/** They are bringing people to a place that no longer takes any. On every page, with a sound. */
export function PlaceClosed() {
  const now = useNow()
  const going = useGoingTo(now)
  const { shelters, isKnown } = useTownHelp(going?.townId)
  if (!going || !isKnown) return null
  const place = shelters.find(({ id }) => id === going.id)
  if (place?.state === 'open') return null
  return (
    <Closed
      key={going.id}
      townId={going.townId}
      words={t(place?.state === 'full' ? '{name} is full now.' : '{name} is not open now.', {
        name: going.name,
      })}
      next={nextOpen(shelters, place, now)}
      now={now}
    />
  )
}

interface ClosedProps {
  words: string
  townId: string
  next: Shelter | undefined
  now: number
}

/** Where now, or why nobody can say that without asking first. */
function nextWords(next: Shelter | undefined, now: number): string {
  if (!next) return t('No other place is open. Call the office.')
  const { name, updatedAt } = next
  return isOldWord(next, now)
    ? t('{name} was open {ago}. Call first.', { name, ago: ago(updatedAt, now) })
    : t('Go to {name}.', { name })
}

/** One row of buttons and never higher: the SOS and the address under it stay in sight. */
function Closed({ words, townId, next, now }: ClosedProps) {
  useEffect(() => keepBeeping(3), [])
  const office = useOffice(townId)
  const url = next && !isOldWord(next, now) && wayTo(next)
  return (
    <div className={styles.closed} role="alert">
      <p>
        <strong>{words}</strong> {nextWords(next, now)}
      </p>
      <div className={styles.two}>
        {url ? (
          <ButtonLink
            key={next.id}
            look="call"
            icon={Navigation}
            href={url}
            target="_blank"
            rel="noreferrer"
            onOpen={() => {
              goTo({ townId, id: next.id, name: next.name })
            }}
          >
            {t('Route')}
          </ButtonLink>
        ) : (
          <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
            {t('Call {office}', { office: translated(office.name) })}
          </ButtonLink>
        )}
        <SteadyButton
          icon={Check}
          onClick={() => {
            goTo(null)
          }}
        >
          {t('I saw this')}
        </SteadyButton>
      </div>
    </div>
  )
}
