import { useState } from 'react'
import { correctIncident } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { isWorking, type Incident } from '../../lib/incidents'
import { DANGER_OPTIONS, KIND_OPTIONS, toDanger, toKind } from '../../lib/kinds'
import { alreadyOver } from '../../lib/over'
import { Button, Dialog, DialogButtons, Select } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'
import { WhatTheyWrote } from './CitizenWords'
import { countOf, HOW_MANY_MISSING, InDanger, isCount, type PeopleThere } from './InDanger'

const knownOf = ({ lifeSafety: life }: Incident): PeopleThere => ({
  trapped: life?.trapped ?? false,
  hurt: life?.injured ?? false,
  people: life?.peopleNeedingHelp === undefined ? '' : String(life.peopleNeedingHelp),
})
/** Only what was changed here, so it never undoes what somebody else wrote meanwhile. */
function changesIn(people: PeopleThere, known: PeopleThere) {
  const count = countOf(people)
  return {
    ...(people.trapped !== known.trapped && { trapped: people.trapped }),
    ...(people.hurt !== known.hurt && { hurt: people.hurt }),
    ...(count !== countOf(known) && { count: count ?? null }),
  }
}

/** The caller said flood, and it is a landslide. Or a call back told us that two are trapped. */
export function CorrectDialog({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const { around } = useLive()
  const [kind, setKind] = useState(toKind(incident.type) ?? 'other')
  const [danger, setDanger] = useState(incident.severity)
  const [known] = useState(() => knownOf(incident))
  const [people, setPeople] = useState(known)
  const { act, busy, isOver } = useWindow(onClose, alreadyOver(incident))
  if (isOver) return null
  const changes = changesIn(people, known)
  const isOther = Object.keys(changes).length > 0
  const isSame = !isOther && kind === incident.type && danger === incident.severity
  const missing = isSame
    ? 'Nothing is different yet.'
    : !isCount(countOf(people)) && HOW_MANY_MISSING
  const isSomeoneGoing = around(incident.id).teams.some(isWorking)
  return (
    <Dialog title="What is it really?" onClose={onClose}>
      <WhatTheyWrote incident={incident} />
      <div className="space-y-4">
        <Select
          label="What happened?"
          value={kind}
          onChange={(value) => {
            setKind(toKind(value) ?? kind)
          }}
          options={KIND_OPTIONS}
        />
        <Select
          label="How bad is it?"
          value={danger}
          onChange={(value) => {
            setDanger(toDanger(value) ?? danger)
          }}
          options={DANGER_OPTIONS}
        />
        <InDanger
          value={people}
          set={(change) => {
            setPeople({ ...people, ...change })
          }}
        />
        {isSomeoneGoing && (
          <p className="text-[14px] text-soft">Whoever is going gets a message about it.</p>
        )}
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={missing !== false}
          onClick={() => {
            const facts = { reportType: kind, severity: danger }
            const who = isOther ? { people: changes } : {}
            void act(() => correctIncident(incident.id, { ...facts, ...who }), 'Corrected.')
          }}
        >
          Save
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
