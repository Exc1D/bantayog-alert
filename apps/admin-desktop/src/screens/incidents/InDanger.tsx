import { MAX_PEOPLE_NEEDING_HELP } from '@bantayog/shared-validators'
import { Field, TickRow } from '../../ui/ui'

/** As typed. The number stays text until it is sent. */
export interface PeopleThere {
  trapped: boolean
  hurt: boolean
  people: string
}

export const HOW_MANY_MISSING = 'Write how many people as a number, or leave it empty.'

/** How many, or undefined when it was left empty. */
export const countOf = ({ people }: Pick<PeopleThere, 'people'>): number | undefined =>
  people.trim() === '' ? undefined : Number(people)

export function isCount(count: number | undefined): boolean {
  if (count === undefined) return true
  return Number.isInteger(count) && count > 0 && count <= MAX_PEOPLE_NEEDING_HELP
}

/** The two things that decide how fast somebody has to be there, and how many to send. */
export function InDanger({
  value,
  set,
}: {
  value: PeopleThere
  set: (change: Partial<PeopleThere>) => void
}) {
  const isAnyone = value.trapped || value.hurt || value.people !== ''
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-x-3">
        <TickRow
          label="People are trapped"
          checked={value.trapped}
          onChange={() => {
            set({ trapped: !value.trapped })
          }}
        />
        <TickRow
          label="People are hurt"
          checked={value.hurt}
          onChange={() => {
            set({ hurt: !value.hurt })
          }}
        />
      </div>
      {isAnyone && (
        <Field
          label="How many people? (if they know)"
          inputMode="numeric"
          autoComplete="off"
          value={value.people}
          onChange={(e) => {
            set({ people: e.target.value })
          }}
        />
      )}
    </div>
  )
}
