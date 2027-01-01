import { useEffect } from 'react'
import { Check, Navigation, TriangleAlert } from 'lucide-react'
import { kmBetween, type Shelter } from '@bantayog/shared-validators'
import { ButtonLink, Notice, SteadyButton } from '../components/ui'
import { goTo, useGoingTo } from '../data/going-to'
import { useNow } from '../hooks/useNow'
import { useTownHelp } from '../hooks/useTownHelp'
import { keepBeeping } from '../lib/alarm'
import { wayTo } from '../lib/directions'
import { t } from '../lib/language'

/** The open one nearest to where they are going anyway. */
function nextOpen(shelters: Shelter[], closed: Shelter | undefined): Shelter | undefined {
  const far = ({ location }: Shelter) =>
    location && closed?.location ? kmBetween(location, closed.location) : Infinity
  return shelters
    .filter(({ state }) => state === 'open')
    .reduce<
      Shelter | undefined
    >((best, one) => (best && far(best) <= far(one) ? best : one), undefined)
}

/** They are bringing people to a place that no longer takes any. On every page, with a sound. */
export function PlaceClosed() {
  const going = useGoingTo(useNow())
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
      next={nextOpen(shelters, place)}
    />
  )
}

interface ClosedProps {
  words: string
  townId: string
  next: Shelter | undefined
}

function Closed({ words, townId, next }: ClosedProps) {
  useEffect(() => keepBeeping(3), [])
  const url = next && wayTo(next)
  return (
    <Notice tone="warn" icon={TriangleAlert} role="alert">
      <strong>{words}</strong>{' '}
      {next
        ? t('Go to {name}.', { name: next.name })
        : t('No other place is open. Call the office.')}
      {url && (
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
          {t('Show the way')}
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
    </Notice>
  )
}
