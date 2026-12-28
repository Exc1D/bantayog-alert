import { useState } from 'react'
import { loadTeamPhoto } from '../../data/actions'
import { useNow } from '../../data/useNow'
import { useRead } from '../../data/useRead'
import type { TeamPhoto } from '../../lib/asks'
import { ago } from '../../lib/words'
import { Spot } from '../../ui/Spot'
import { Dialog } from '../../ui/ui'

const FRAME = 'grid h-28 w-40 place-items-center overflow-hidden rounded-lg border border-line'

function waitingWords(value: string | null | undefined, failing: boolean): string {
  if (value === null) return 'This photo was deleted.'
  return failing ? 'Not here yet. Trying again…' : 'Getting the photo…'
}

function Photo({ photo, name }: { photo: TeamPhoto; name: string }) {
  const { value, failing } = useRead(`team-photo/${photo.id}`, () => loadTeamPhoto(photo.id))
  const [isOpen, setIsOpen] = useState(false)
  const now = useNow()
  if (!value) {
    return (
      <span role="status" className={`${FRAME} bg-raised p-2 text-center text-[13px] text-soft`}>
        {waitingWords(value, failing)}
      </span>
    )
  }
  const alt = `Taken by ${name}`
  return (
    <>
      <button
        type="button"
        className={FRAME}
        onClick={() => {
          setIsOpen(true)
        }}
      >
        <img src={value} alt={`${alt}, ${ago(photo.at, now)}`} className="h-28 w-40 object-cover" />
      </button>
      {isOpen && (
        <Dialog
          title={`Photo from ${name}, ${ago(photo.at, now)}`}
          onClose={() => {
            setIsOpen(false)
          }}
        >
          <img src={value} alt={`${alt}, full size`} className="w-full rounded-lg" />
        </Dialog>
      )}
    </>
  )
}

/** What their own people see out there, the newest first. */
export function TeamPhotos({ photos, name }: { photos: TeamPhoto[]; name: string }) {
  if (photos.length === 0) return null
  return (
    <ul className="mt-2 flex gap-2 overflow-x-auto" aria-label={`Photos from ${name}`}>
      {[...photos]
        .sort((a, b) => b.at - a.at)
        .map((photo) => (
          <li key={photo.id} className="shrink-0">
            <Spot id={photo.id}>
              <Photo photo={photo} name={name} />
            </Spot>
          </li>
        ))}
    </ul>
  )
}
