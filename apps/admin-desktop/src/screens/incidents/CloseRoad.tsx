import { useCallback, useState } from 'react'
import { Ban } from 'lucide-react'
import { saysRoadBlocked } from '@bantayog/shared-validators'
import { useClosedRoads } from '../../data/useClosedRoads'
import { readPlace } from '../../data/useIncident'
import { useLive } from '../../data/LiveData'
import type { Incident, Place, Team } from '../../lib/incidents'
import { ago } from '../../lib/words'
import { Button } from '../../ui/ui'
import { RoadDialog } from '../public/Roads'

export function RoadWindow({
  townId,
  start,
  isGuess = false,
  name = '',
  about,
  leave,
  onClose,
}: {
  townId: string
  start?: Place | undefined
  isGuess?: boolean
  name?: string
  about?: string
  leave?: string
  onClose: () => void
}) {
  const roads = useClosedRoads([townId])
  return (
    <RoadDialog
      {...{ townId, roads, start, isGuess, name, about, onClose }}
      {...(leave && { leave })}
    />
  )
}

/** The caller says that nobody gets through: then nobody else should drive there. */
export function CloseRoadHere({ townId, place }: { townId: string; place: Place }) {
  const [isOpen, setIsOpen] = useState(false)
  const close = useCallback(() => {
    setIsOpen(false)
  }, [])
  return (
    <>
      <Button
        onClick={() => {
          setIsOpen(true)
        }}
      >
        <Ban size={18} aria-hidden="true" /> Mark a closed road here
      </Button>
      {isOpen && <RoadWindow {...{ townId, start: place }} onClose={close} />}
    </>
  )
}

/** One team stood before it. The next one should know before they leave. */
export function RoadFromTeam({
  team,
  name,
  incident: { townId, place },
}: {
  team: Pick<Team, 'says' | 'note' | 'responderUid'>
  name: string
  incident: Pick<Incident, 'townId' | 'place'>
}) {
  const { scope } = useLive()
  const [busy, setBusy] = useState(false)
  const [start, setStart] = useState<{
    place: Place | undefined
    about: string
    isGuess: boolean
  }>()
  const close = useCallback(() => {
    setStart(undefined)
  }, [])
  const isBlocked = [team.says?.text, team.note].some((words) => words && saysRoadBlocked(words))
  // Only the office of the town can close a road.
  if (!isBlocked || scope.level === 'agency') return null
  const find = async () => {
    setBusy(true)
    const theirs = await readPlace(team.responderUid).catch((err: unknown) => {
      console.warn('[road] cannot read where the team is', err)
      return null
    })
    setBusy(false)
    setStart(
      theirs
        ? {
            place: theirs,
            about: `The pin stands where ${name} was last seen, ${ago(theirs.at, Date.now())}. Move it if the closed part is somewhere else.`,
            isGuess: false,
          }
        : {
            ...{ place, isGuess: true },
            about: `We do not know where ${name} is. Ask them where it is closed, and move the pin there.`,
          },
    )
  }
  return (
    <>
      <Button className="mt-2" busy={busy} onClick={() => void find()}>
        <Ban size={18} aria-hidden="true" /> Mark this road as closed
      </Button>
      {start && (
        <RoadWindow
          {...{ townId, start: start.place, about: start.about, isGuess: start.isGuess }}
          onClose={close}
        />
      )}
    </>
  )
}
