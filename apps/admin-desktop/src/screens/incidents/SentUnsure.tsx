import { useLive } from '../../data/LiveData'
import { CallResponder } from './CallResponder'

/** Who was chosen when Send was pressed. The list itself changes while they are sent. */
export interface Going {
  uids: string[]
  who: string
}

/** Shown while people are being sent and the line is gone: only a call can tell. */
export function SentUnsure({ uids, who }: Going) {
  const { responder } = useLive()
  const people = uids.map(responder).filter((person) => person !== undefined)
  return (
    <div role="status">
      <p className="font-semibold text-warn">We do not know if this went out. Call {who}.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {people.map((person) => (
          <CallResponder key={person.uid} responder={person} named />
        ))}
      </div>
    </div>
  )
}
