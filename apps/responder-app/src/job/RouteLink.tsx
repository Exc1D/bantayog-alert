import { MapPinOff, Navigation } from 'lucide-react'
import { ButtonLink } from '../components/ui'
import type { Incident } from '../data/incident'
import { directionsUrl } from '../lib/directions'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { PIN_WARNING } from '../lib/words'

interface Props {
  job: Incident
  /** What a screen reader says. */
  name: Words
  words: Words
  className?: string | undefined
  onOpen?: () => void
}

/** Opens the map app of the phone. Shows on itself when the pin may lead them to the wrong place. */
export function RouteLink({ job, name, words, className, onOpen }: Props) {
  const url = directionsUrl(job)
  if (!url) return null
  const isSure = job.pin === 'exact'
  return (
    <ButtonLink
      look="call"
      icon={isSure ? Navigation : MapPinOff}
      className={className}
      {...(onOpen && { onOpen })}
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={isSure ? t(name) : `${t(name)}. ${t(PIN_WARNING)}`}
    >
      {t(words)}
    </ButtonLink>
  )
}
